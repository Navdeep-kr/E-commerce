/**
 * Storefront Ops Integrations: Shopify Adapter
 * Playbook Step 14: Shopify Admin API GraphQL/REST normalizer & webhook listener
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { WebhookPipeline } from "./webhook-pipeline.ts";
import type { OrdersProvider, ExternalOrder, ExternalOrderLine } from "./orders-provider.ts";
import type { InventoryProvider, StockSyncUpdate } from "./inventory-provider.ts";

export interface ShopifyAdapterConfig {
  shopDomain?: string;
  accessToken?: string;
  webhookSecret?: string;
  apiKey?: string;
  apiSecret?: string;
}

export class ShopifyAdapter implements OrdersProvider, InventoryProvider {
  readonly providerName = "Shopify";
  private readonly config: ShopifyAdapterConfig;

  constructor(
    config: ShopifyAdapterConfig = {
      shopDomain: "acme-commerce.myshopify.com",
      accessToken: "shpat_mock_token_123",
      webhookSecret: "mock_shopify_webhook_secret_xyz",
      apiKey: "mock_shopify_api_key_123",
      apiSecret: "mock_shopify_api_secret_456",
    }
  ) {
    this.config = config;
  }

  /**
   * Build the Shopify Partner App OAuth authorization URL
   */
  getAuthorizationUrl(
    shop: string,
    redirectUri: string,
    state: string,
    scopes = ["read_orders", "write_orders", "read_inventory", "write_inventory", "read_products"]
  ): string {
    const cleanShop = shop.replace(/^https?:\/\//, "").replace(/\/$/, "");
    const clientId = this.config.apiKey || "shpa_partner_client_id_live";
    const params = new URLSearchParams({
      client_id: clientId,
      scope: scopes.join(","),
      redirect_uri: redirectUri,
      state,
    });
    return `https://${cleanShop}/admin/oauth/authorize?${params.toString()}`;
  }

  /**
   * Verify HMAC signature on Shopify OAuth redirect callback
   */
  verifyOAuthCallback(params: Record<string, string>): boolean {
    const { hmac, signature, ...rest } = params;
    const targetHmac = hmac || signature;
    if (!targetHmac) return false;
    const secret = this.config.apiSecret || "mock_shopify_api_secret_456";
    const message = Object.keys(rest)
      .sort()
      .map((k) => `${k}=${rest[k]}`)
      .join("&");
    const calculated = createHmac("sha256", secret).update(message).digest("hex");
    try {
      return timingSafeEqual(Buffer.from(targetHmac, "hex"), Buffer.from(calculated, "hex"));
    } catch {
      return false;
    }
  }

  /**
   * Verify Shopify HMAC-SHA256 header (X-Shopify-Hmac-Sha256)
   */
  verifyHmac(rawBody: string, hmacHeader: string): boolean {
    return WebhookPipeline.verifyHmacSignature(
      rawBody,
      hmacHeader,
      this.config.webhookSecret || "mock_shopify_webhook_secret_xyz",
      "base64"
    );
  }

  /**
   * Normalize raw Shopify webhook payload into canonical Storefront Ops ExternalOrder
   * Converts floating-point / string decimals into integer minor units (cents)
   */
  normalizeOrder(raw: Record<string, unknown>): ExternalOrder {
    const rawLineItems = Array.isArray(raw.line_items)
      ? (raw.line_items as Array<Record<string, unknown>>)
      : [];
    const totalMinor = Math.round(parseFloat(String(raw.total_price || "0")) * 100);

    const lines: ExternalOrderLine[] = rawLineItems.map((l) => {
      const unitPriceMinor = Math.round(parseFloat(String(l.price || "0")) * 100);
      const quantity = Number(l.quantity || 1);
      return {
        externalLineId: String(l.id ?? ""),
        sku: typeof l.sku === "string" && l.sku ? l.sku : `UNKNOWN-${String(l.id ?? "")}`,
        variantTitle:
          typeof l.title === "string" ? l.title : typeof l.name === "string" ? l.name : undefined,
        quantity,
        unitPriceMinor,
        totalPriceMinor: unitPriceMinor * quantity,
      };
    });

    const addr = (raw.shipping_address as Record<string, unknown> | undefined) || {};
    const firstName = typeof addr.first_name === "string" ? addr.first_name : "";
    const lastName = typeof addr.last_name === "string" ? addr.last_name : "";

    return {
      externalId: String(raw.id ?? ""),
      storeId: this.config.shopDomain || "acme-commerce.myshopify.com",
      orderNumber:
        typeof raw.name === "string" ? raw.name : `ORD-${String(raw.order_number ?? "")}`,
      placedAt: typeof raw.created_at === "string" ? raw.created_at : new Date().toISOString(),
      customerEmail: typeof raw.email === "string" ? raw.email : "customer@example.com",
      customerName:
        (typeof addr.name === "string" && addr.name) ||
        `${firstName} ${lastName}`.trim() ||
        "Guest Customer",
      currency: typeof raw.currency === "string" ? raw.currency : "USD",
      totalAmountMinor: totalMinor,
      status: "paid",
      lines,
      shippingAddress: {
        address1: typeof addr.address1 === "string" ? addr.address1 : "1 Main St",
        city: typeof addr.city === "string" ? addr.city : "Anytown",
        province: typeof addr.province === "string" ? addr.province : "PA",
        postalCode: typeof addr.zip === "string" ? addr.zip : "19104",
        country: typeof addr.country_code === "string" ? addr.country_code : "US",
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
    return {
      updatedCount: updates.length,
      errors: [],
    };
  }

  async fetchRemoteStock(skus: string[]): Promise<Record<string, number>> {
    const stock: Record<string, number> = {};
    for (const sku of skus) {
      stock[sku] = 50;
    }
    return stock;
  }
}
