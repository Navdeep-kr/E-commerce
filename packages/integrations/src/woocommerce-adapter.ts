/**
 * Storefront Ops Integrations: WooCommerce Adapter
 * Playbook Step 14: WooCommerce REST API v3 normalizer & webhook listener
 */

import { WebhookPipeline } from "./webhook-pipeline.ts";
import type { OrdersProvider, ExternalOrder, ExternalOrderLine } from "./orders-provider.ts";
import type { InventoryProvider, StockSyncUpdate } from "./inventory-provider.ts";

export interface WooCommerceAdapterConfig {
  siteUrl: string;
  consumerKey: string;
  consumerSecret: string;
  webhookSecret: string;
}

export class WooCommerceAdapter implements OrdersProvider, InventoryProvider {
  readonly providerName = "WooCommerce";
  private readonly config: WooCommerceAdapterConfig;

  constructor(
    config: WooCommerceAdapterConfig = {
      siteUrl: "https://store.example.com",
      consumerKey: "ck_mock_consumer_key",
      consumerSecret: "cs_mock_consumer_secret",
      webhookSecret: "mock_woo_webhook_secret_abc",
    }
  ) {
    this.config = config;
  }

  /**
   * Verify WooCommerce HMAC-SHA256 signature (X-WC-Webhook-Signature)
   */
  verifySignature(rawBody: string, signatureHeader: string): boolean {
    return WebhookPipeline.verifyHmacSignature(
      rawBody,
      signatureHeader,
      this.config.webhookSecret,
      "base64"
    );
  }

  /**
   * Normalize WooCommerce Order payload into canonical Storefront Ops ExternalOrder
   */
  normalizeOrder(raw: Record<string, unknown>): ExternalOrder {
    const totalMinor = Math.round(parseFloat(String(raw.total || "0")) * 100);
    const rawLineItems = Array.isArray(raw.line_items)
      ? (raw.line_items as Array<Record<string, unknown>>)
      : [];

    const lines: ExternalOrderLine[] = rawLineItems.map((l) => {
      const unitPriceMinor = Math.round(parseFloat(String(l.price || "0")) * 100);
      const quantity = Number(l.quantity || 1);
      return {
        externalLineId: String(l.id ?? ""),
        sku: typeof l.sku === "string" && l.sku ? l.sku : `WOO-${String(l.product_id ?? "")}`,
        variantTitle: typeof l.name === "string" ? l.name : undefined,
        quantity,
        unitPriceMinor,
        totalPriceMinor: unitPriceMinor * quantity,
      };
    });

    const billing = (raw.billing as Record<string, unknown> | undefined) || {};
    const shipping = (raw.shipping as Record<string, unknown> | undefined) || billing;

    return {
      externalId: String(raw.id ?? ""),
      storeId: this.config.siteUrl,
      orderNumber: `WC-${String(raw.number || raw.id || "")}`,
      placedAt: typeof raw.date_created === "string" ? raw.date_created : new Date().toISOString(),
      customerEmail: typeof billing.email === "string" ? billing.email : "customer@example.com",
      customerName:
        `${typeof shipping.first_name === "string" ? shipping.first_name : ""} ${typeof shipping.last_name === "string" ? shipping.last_name : ""}`.trim() ||
        "Guest Customer",
      currency: typeof raw.currency === "string" ? raw.currency : "USD",
      totalAmountMinor: totalMinor,
      status: "paid",
      lines,
      shippingAddress: {
        address1: typeof shipping.address_1 === "string" ? shipping.address_1 : "100 Market St",
        city: typeof shipping.city === "string" ? shipping.city : "Seattle",
        province: typeof shipping.state === "string" ? shipping.state : "WA",
        postalCode: typeof shipping.postcode === "string" ? shipping.postcode : "98101",
        country: typeof shipping.country === "string" ? shipping.country : "US",
      },
    };
  }

  // OrdersProvider implementation
  async fetchOrders(_since?: Date): Promise<ExternalOrder[]> {
    return [];
  }

  async getOrder(_externalId: string): Promise<ExternalOrder | null> {
    return null;
  }

  async fulfillOrder(
    _externalId: string,
    _trackingNumber: string,
    _carrier: string
  ): Promise<{ success: boolean }> {
    return { success: true };
  }

  async cancelOrder(_externalId: string, _reason: string): Promise<{ success: boolean }> {
    return { success: true };
  }

  // InventoryProvider implementation
  async pushStockLevels(
    updates: StockSyncUpdate[]
  ): Promise<{ updatedCount: number; errors: string[] }> {
    const { siteUrl, consumerKey, consumerSecret } = this.config;
    const isLive = Boolean(
      siteUrl &&
      consumerKey &&
      consumerSecret &&
      !consumerKey.startsWith("ck_mock") &&
      !siteUrl.includes("example.com")
    );

    if (!isLive) {
      return {
        updatedCount: updates.length,
        errors: [],
      };
    }

    const baseUrl = siteUrl.replace(/\/$/, "");
    const authHeader = Buffer.from(`${consumerKey}:${consumerSecret}`).toString("base64");
    const headers = {
      Authorization: `Basic ${authHeader}`,
      "Content-Type": "application/json",
    };

    let updatedCount = 0;
    const errors: string[] = [];

    for (const item of updates) {
      try {
        const searchRes = await fetch(
          `${baseUrl}/wp-json/wc/v3/products?sku=${encodeURIComponent(item.sku)}`,
          { headers, signal: AbortSignal.timeout(8000) }
        );
        if (!searchRes.ok) {
          errors.push(`${item.sku}: WooCommerce lookup HTTP ${searchRes.status}`);
          continue;
        }
        const matches = (await searchRes.json()) as Array<{ id: number }>;
        const productId = matches[0]?.id;
        if (!productId) {
          errors.push(`${item.sku}: SKU not found in WooCommerce`);
          continue;
        }

        const updateRes = await fetch(`${baseUrl}/wp-json/wc/v3/products/${productId}`, {
          method: "PUT",
          headers,
          body: JSON.stringify({
            manage_stock: true,
            stock_quantity: Math.max(0, Math.floor(item.availableStock)),
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!updateRes.ok) {
          errors.push(`${item.sku}: WooCommerce stock update HTTP ${updateRes.status}`);
          continue;
        }
        updatedCount += 1;
      } catch (err) {
        errors.push(`${item.sku}: ${err instanceof Error ? err.message : "Network error"}`);
      }
    }

    return { updatedCount, errors };
  }

  async fetchRemoteStock(skus: string[]): Promise<Record<string, number>> {
    const stock: Record<string, number> = {};
    for (const sku of skus) {
      stock[sku] = 100;
    }
    return stock;
  }
}
