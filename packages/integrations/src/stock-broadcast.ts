/**
 * Storefront Ops Integrations: Omnichannel Stock Broadcast Engine
 * Prevents overselling by computing buffered available stock and dispatching
 * outbound inventory updates across connected marketplaces & storefronts.
 */

import type { ChannelPlatform } from "./marketplace-adapter.ts";

export interface ChannelStockPushSpec {
  platform: ChannelPlatform;
  apiProtocol: string;
  supportsRealTimePush: boolean;
}

export const CHANNEL_STOCK_PROTOCOLS: Record<ChannelPlatform, ChannelStockPushSpec> = {
  amazon: {
    platform: "amazon",
    apiProtocol: "SP-API Feeds Inventory v2",
    supportsRealTimePush: true,
  },
  flipkart: {
    platform: "flipkart",
    apiProtocol: "Flipkart Seller Hub Listings v3",
    supportsRealTimePush: true,
  },
  meesho: {
    platform: "meesho",
    apiProtocol: "Meesho Supplier Stock Sync",
    supportsRealTimePush: true,
  },
  myntra: {
    platform: "myntra",
    apiProtocol: "Myntra PPMP Inventory API",
    supportsRealTimePush: true,
  },
  ajio: { platform: "ajio", apiProtocol: "AJIO Seller Inventory API", supportsRealTimePush: true },
  nykaa: {
    platform: "nykaa",
    apiProtocol: "Nykaa Merchant Stock Feed",
    supportsRealTimePush: true,
  },
  ebay: {
    platform: "ebay",
    apiProtocol: "eBay Inventory API (bulkUpdate)",
    supportsRealTimePush: true,
  },
  etsy: { platform: "etsy", apiProtocol: "Etsy Open API v3 Listings", supportsRealTimePush: true },
  walmart: {
    platform: "walmart",
    apiProtocol: "Walmart Marketplace Inventory v3",
    supportsRealTimePush: true,
  },
  tiktok_shop: {
    platform: "tiktok_shop",
    apiProtocol: "TikTok Shop Stock Sync API",
    supportsRealTimePush: true,
  },
  shopify: {
    platform: "shopify",
    apiProtocol: "Shopify InventoryLevel GraphQL",
    supportsRealTimePush: true,
  },
  woocommerce: {
    platform: "woocommerce",
    apiProtocol: "WooCommerce REST Products Batch",
    supportsRealTimePush: true,
  },
  stripe: { platform: "stripe", apiProtocol: "Payment Gateway (N/A)", supportsRealTimePush: false },
  carrier: {
    platform: "carrier",
    apiProtocol: "Shipping Aggregator (N/A)",
    supportsRealTimePush: false,
  },
};

export interface TargetChannelConfig {
  storeId: string;
  storeName: string;
  platform: ChannelPlatform;
  status: "connected" | "disconnected" | "error";
  stockSyncEnabled?: boolean;
  safetyBuffer?: number;
}

export interface ComputedBroadcastJob {
  storeId: string;
  storeName: string;
  platform: ChannelPlatform;
  protocol: string;
  sku: string;
  warehouseAvailable: number;
  safetyBuffer: number;
  pushedQuantity: number;
  triggerSource: string;
}

export class StockBroadcastEngine {
  /**
   * Apply per-channel safety buffer (clamped to zero) to protect against final-unit overselling.
   */
  static computeBufferedQuantity(warehouseAvailable: number, safetyBuffer = 0): number {
    const cleanAvail = Math.max(0, Math.floor(warehouseAvailable));
    const cleanBuffer = Math.max(0, Math.floor(safetyBuffer));
    return Math.max(0, cleanAvail - cleanBuffer);
  }

  static supportsStockSync(platform: ChannelPlatform): boolean {
    return CHANNEL_STOCK_PROTOCOLS[platform]?.supportsRealTimePush ?? false;
  }

  /**
   * Build outbound stock push jobs for all active inventory-capable sales channels.
   */
  static planBroadcastJobs(
    skuUpdates: Array<{ sku: string; available: number }>,
    channels: TargetChannelConfig[],
    triggerSource: string
  ): ComputedBroadcastJob[] {
    if (skuUpdates.length === 0 || channels.length === 0) return [];

    // Deduplicate SKU updates keeping the latest available count per SKU
    const latestBySku = new Map<string, number>();
    for (const upd of skuUpdates) {
      latestBySku.set(upd.sku, upd.available);
    }

    const activeTargets = channels.filter(
      (ch) =>
        ch.status === "connected" &&
        ch.stockSyncEnabled !== false &&
        this.supportsStockSync(ch.platform)
    );

    const jobs: ComputedBroadcastJob[] = [];
    for (const [sku, warehouseAvailable] of latestBySku.entries()) {
      for (const ch of activeTargets) {
        const safetyBuffer = Math.max(0, Math.floor(ch.safetyBuffer || 0));
        const spec = CHANNEL_STOCK_PROTOCOLS[ch.platform];
        jobs.push({
          storeId: ch.storeId,
          storeName: ch.storeName,
          platform: ch.platform,
          protocol: spec.apiProtocol,
          sku,
          warehouseAvailable,
          safetyBuffer,
          pushedQuantity: this.computeBufferedQuantity(warehouseAvailable, safetyBuffer),
          triggerSource,
        });
      }
    }

    return jobs;
  }
}
