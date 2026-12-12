/**
 * Storefront Ops Integrations: Multi-Marketplace & Channel Adapters
 * Supports Amazon (SP-API), Flipkart (Seller Hub), Meesho, Myntra, Ajio, Nykaa,
 * eBay, Etsy, Walmart, TikTok Shop, Shopify, WooCommerce, Stripe, and Carriers.
 */

import { WebhookPipeline } from "./webhook-pipeline.ts";
import type { ExternalOrder, ExternalOrderLine } from "./orders-provider.ts";

export type ChannelPlatform =
  | "amazon"
  | "flipkart"
  | "meesho"
  | "myntra"
  | "ajio"
  | "nykaa"
  | "ebay"
  | "etsy"
  | "walmart"
  | "tiktok_shop"
  | "shopify"
  | "woocommerce"
  | "stripe"
  | "carrier";

export type MarketplaceCategory =
  "indian_marketplace" | "global_marketplace" | "d2c_storefront" | "payments" | "shipping";

export interface MarketplaceDefinition {
  id: ChannelPlatform;
  name: string;
  shortName: string;
  category: MarketplaceCategory;
  region: string;
  defaultCurrency: string;
  webhookEndpoint: string;
  description: string;
  capabilities: string[];
  sellerIdLabel: string;
  sellerIdPlaceholder: string;
  regionOptions?: string[];
  tokenLabel: string;
  tokenPlaceholder: string;
}

export const MARKETPLACE_CATALOG: MarketplaceDefinition[] = [
  {
    id: "amazon",
    name: "Amazon Seller Central (SP-API)",
    shortName: "Amazon",
    category: "indian_marketplace",
    region: "IN / US / EU / UK",
    defaultCurrency: "INR",
    webhookEndpoint: "/api/webhooks/marketplace?platform=amazon",
    description:
      "Bi-directional order ingest, FBM/EasyShip labels, and real-time FBA/Seller stock sync via SP-API.",
    capabilities: ["Orders Sync", "Inventory Push", "EasyShip / FBM Labels"],
    sellerIdLabel: "Merchant / Seller ID",
    sellerIdPlaceholder: "e.g. A21TJRUUN4KGV",
    regionOptions: ["Amazon.in (India)", "Amazon.com (US)", "Amazon.co.uk (UK)", "Amazon.de (EU)"],
    tokenLabel: "LWA Refresh Token / Client Secret",
    tokenPlaceholder: "Atzr|IwEBIA...",
  },
  {
    id: "flipkart",
    name: "Flipkart Seller Hub API v3",
    shortName: "Flipkart",
    category: "indian_marketplace",
    region: "India",
    defaultCurrency: "INR",
    webhookEndpoint: "/api/webhooks/marketplace?platform=flipkart",
    description:
      "Sync Flipkart Assured & Express orders, generate eKart dispatch labels, and track SLA cutoffs.",
    capabilities: ["Orders v3", "eKart Manifest", "Inventory Lock"],
    sellerIdLabel: "Flipkart Seller ID / Location ID",
    sellerIdPlaceholder: "e.g. LOC-BLR-9012",
    regionOptions: ["India (Flipkart National)", "India (Flipkart Hyperlocal)"],
    tokenLabel: "App Secret / Bearer Token",
    tokenPlaceholder: "fk_live_app_secret_...",
  },
  {
    id: "meesho",
    name: "Meesho Supplier Panel",
    shortName: "Meesho",
    category: "indian_marketplace",
    region: "India",
    defaultCurrency: "INR",
    webhookEndpoint: "/api/webhooks/marketplace?platform=meesho",
    description:
      "High-volume Meesho order aggregation, automated RTO risk scoring, and thermal shipping manifests.",
    capabilities: ["Order Pull", "RTO Guard", "Catalog & Price Sync"],
    sellerIdLabel: "Meesho Supplier ID",
    sellerIdPlaceholder: "e.g. SUP-MSH-44120",
    regionOptions: ["India (Meesho National)"],
    tokenLabel: "Supplier API Token",
    tokenPlaceholder: "msh_token_...",
  },
  {
    id: "myntra",
    name: "Myntra Partner Portal (PPMP)",
    shortName: "Myntra",
    category: "indian_marketplace",
    region: "India",
    defaultCurrency: "INR",
    webhookEndpoint: "/api/webhooks/marketplace?platform=myntra",
    description:
      "Fashion & apparel omnichannel order routing, size-level inventory reservations, and Myntra Logistics labels.",
    capabilities: ["PPMP Orders", "Size-Variant Sync", "Returns Intake"],
    sellerIdLabel: "Myntra Partner / Store Code",
    sellerIdPlaceholder: "e.g. MYN-WAREHOUSE-01",
    regionOptions: ["India (Myntra PPMP)", "India (Myntra MFB)"],
    tokenLabel: "Partner API Key",
    tokenPlaceholder: "myn_api_...",
  },
  {
    id: "ajio",
    name: "AJIO Dropship & Marketplace",
    shortName: "AJIO",
    category: "indian_marketplace",
    region: "India",
    defaultCurrency: "INR",
    webhookEndpoint: "/api/webhooks/marketplace?platform=ajio",
    description:
      "Automate Reliance AJIO Dropship POs, barcode packing verification, and invoice generation.",
    capabilities: ["Dropship Orders", "GST Invoice", "Stock Push"],
    sellerIdLabel: "AJIO Vendor Code",
    sellerIdPlaceholder: "e.g. AJIO-VND-772",
    regionOptions: ["India (AJIO Business / Dropship)"],
    tokenLabel: "Reliance API Token",
    tokenPlaceholder: "ajio_secret_...",
  },
  {
    id: "nykaa",
    name: "Nykaa / Nykaa Fashion Hub",
    shortName: "Nykaa",
    category: "indian_marketplace",
    region: "India",
    defaultCurrency: "INR",
    webhookEndpoint: "/api/webhooks/marketplace?platform=nykaa",
    description:
      "Beauty & lifestyle channel sync with batch/expiry warehouse bin tracking and courier dispatch.",
    capabilities: ["Order Ingest", "Batch Tracking", "Inventory Sync"],
    sellerIdLabel: "Nykaa Brand / Vendor ID",
    sellerIdPlaceholder: "e.g. NYK-8821",
    regionOptions: ["India (Nykaa Beauty)", "India (Nykaa Fashion)"],
    tokenLabel: "API Access Token",
    tokenPlaceholder: "nyk_live_...",
  },
  {
    id: "shopify",
    name: "Shopify Admin & Partner OAuth",
    shortName: "Shopify",
    category: "d2c_storefront",
    region: "Global",
    defaultCurrency: "USD",
    webhookEndpoint: "/api/webhooks/shopify",
    description:
      "1-click Partner OAuth app install with instant order webhooks, inventory sync, and fulfillment pushback.",
    capabilities: ["OAuth Install", "Real-Time Webhooks", "Fulfillment Sync"],
    sellerIdLabel: "Shopify Domain (.myshopify.com)",
    sellerIdPlaceholder: "your-brand.myshopify.com",
    tokenLabel: "Admin API Access Token",
    tokenPlaceholder: "shpat_xxxxxxxxxxxxxxxxxxxx",
  },
  {
    id: "woocommerce",
    name: "WooCommerce Store REST API v3",
    shortName: "WooCommerce",
    category: "d2c_storefront",
    region: "Global",
    defaultCurrency: "USD",
    webhookEndpoint: "/api/webhooks/woocommerce",
    description:
      "WordPress/WooCommerce bi-directional order & stock sync with HMAC webhook verification.",
    capabilities: ["REST v3 Orders", "Stock Push", "Refund Webhooks"],
    sellerIdLabel: "Store URL",
    sellerIdPlaceholder: "https://store.example.com",
    tokenLabel: "Consumer Key / Secret",
    tokenPlaceholder: "ck_xxxxxxxxxxxxxxxxxxxx",
  },
  {
    id: "walmart",
    name: "Walmart Marketplace US/CA",
    shortName: "Walmart",
    category: "global_marketplace",
    region: "US / Canada",
    defaultCurrency: "USD",
    webhookEndpoint: "/api/webhooks/marketplace?platform=walmart",
    description:
      "Walmart Seller Center order ingestion, WFS/Seller-Fulfilled tracking updates, and lag-time inventory protection.",
    capabilities: ["Order Ingestion", "Tracking Push", "Price & Stock"],
    sellerIdLabel: "Walmart Partner / Client ID",
    sellerIdPlaceholder: "e.g. WM-PARTNER-1092",
    regionOptions: ["Walmart US", "Walmart Canada"],
    tokenLabel: "Walmart Client Secret",
    tokenPlaceholder: "wm_sec_...",
  },
  {
    id: "ebay",
    name: "eBay Sell Fulfillment API",
    shortName: "eBay",
    category: "global_marketplace",
    region: "Global",
    defaultCurrency: "USD",
    webhookEndpoint: "/api/webhooks/marketplace?platform=ebay",
    description:
      "Ingest eBay fixed-price & auction orders, push carrier tracking numbers, and sync multi-warehouse SKU levels.",
    capabilities: ["Fulfillment API", "Tracking Upload", "Inventory Sync"],
    sellerIdLabel: "eBay Seller Username / Store ID",
    sellerIdPlaceholder: "e.g. acme_official_store",
    regionOptions: ["eBay US", "eBay UK", "eBay DE", "eBay AU"],
    tokenLabel: "OAuth User Token",
    tokenPlaceholder: "v^1.1#i^1#...",
  },
  {
    id: "etsy",
    name: "Etsy Open API v3",
    shortName: "Etsy",
    category: "global_marketplace",
    region: "Global",
    defaultCurrency: "USD",
    webhookEndpoint: "/api/webhooks/marketplace?platform=etsy",
    description:
      "Sync Etsy shop receipts, custom personalization notes, and automatic dispatch tracking notifications.",
    capabilities: ["Receipts Sync", "Personalization Notes", "Dispatch Push"],
    sellerIdLabel: "Etsy Shop ID",
    sellerIdPlaceholder: "e.g. 29481029",
    regionOptions: ["Etsy Global"],
    tokenLabel: "Etsy OAuth Token",
    tokenPlaceholder: "etsy_v3_...",
  },
  {
    id: "tiktok_shop",
    name: "TikTok Shop Seller Center",
    shortName: "TikTok Shop",
    category: "global_marketplace",
    region: "US / UK / SEA",
    defaultCurrency: "USD",
    webhookEndpoint: "/api/webhooks/marketplace?platform=tiktok_shop",
    description:
      "Handle viral creator order spikes with automatic fraud hold rules, fast pack queues, and SLA countdowns.",
    capabilities: ["Viral Spike Buffer", "Order Sync", "Carrier Dispatch"],
    sellerIdLabel: "TikTok Shop Cipher / Store ID",
    sellerIdPlaceholder: "e.g. TT-SHOP-88210",
    regionOptions: ["TikTok Shop US", "TikTok Shop UK", "TikTok Shop SEA"],
    tokenLabel: "App Secret / Access Token",
    tokenPlaceholder: "tt_live_...",
  },
  {
    id: "stripe",
    name: "Stripe Payments & Billing",
    shortName: "Stripe",
    category: "payments",
    region: "Global",
    defaultCurrency: "USD",
    webhookEndpoint: "/api/webhooks/stripe",
    description:
      "Payment capture, 1-click support refunds, dispute alerts, and SaaS subscription billing.",
    capabilities: ["Payments & Refunds", "Payout Reconciliation", "Billing"],
    sellerIdLabel: "Stripe Account ID",
    sellerIdPlaceholder: "acct_xxxxxxxxxxxx",
    tokenLabel: "Webhook Signing Secret",
    tokenPlaceholder: "whsec_xxxxxxxxxxxx",
  },
  {
    id: "carrier",
    name: "Shippo / EasyPost / Shiprocket Carriers",
    shortName: "Carriers",
    category: "shipping",
    region: "Global & India",
    defaultCurrency: "USD",
    webhookEndpoint: "/api/fulfillment/rates",
    description:
      "Rate shopping and live 4x6 label generation across USPS, UPS, FedEx, DHL, Delhivery, and Bluedart.",
    capabilities: ["Rate Shopping", "4x6 Thermal Labels", "Live Tracking"],
    sellerIdLabel: "Carrier Account Label",
    sellerIdPlaceholder: "e.g. Primary Dispatch Dock",
    tokenLabel: "API Token",
    tokenPlaceholder: "shippo_live_... or delhivery_...",
  },
];

export class MarketplaceAdapter {
  static getCatalog(): MarketplaceDefinition[] {
    return MARKETPLACE_CATALOG;
  }

  static getDefinition(platform: string): MarketplaceDefinition | undefined {
    return MARKETPLACE_CATALOG.find((m) => m.id === platform);
  }

  static verifyHmac(
    rawBody: string,
    signatureHeader: string,
    secret: string = "mock_marketplace_secret"
  ): boolean {
    if (!signatureHeader) return false;
    return WebhookPipeline.verifyHmacSignature(rawBody, signatureHeader, secret);
  }

  /**
   * Normalize inbound webhook payload from Amazon, Flipkart, Meesho, Myntra, Walmart, eBay, Etsy, or TikTok Shop
   * strictly converting monetary amounts to integer minor units (zero floating-point errors).
   */
  static normalizeOrder(platform: ChannelPlatform, raw: Record<string, unknown>): ExternalOrder {
    const def = this.getDefinition(platform);
    const asObj = (val: unknown): Record<string, unknown> =>
      val && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
    const toMinor = (val: unknown): number => {
      if (typeof val === "number" && Number.isFinite(val)) {
        return Math.round(val * 100);
      }
      if (typeof val === "string") {
        const cleaned = val.replace(/[^0-9.-]/g, "");
        const parsed = parseFloat(cleaned);
        return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
      }
      return 0;
    };

    // Amazon SP-API order payload mapping
    if (platform === "amazon") {
      const orderTotal = asObj(raw.OrderTotal);
      const buyerInfo = asObj(raw.BuyerInfo);
      const totalMinor = toMinor(orderTotal.Amount ?? raw.total ?? 1499);
      const addr = asObj(raw.ShippingAddress);
      const rawOrderItems = Array.isArray(raw.OrderItems)
        ? raw.OrderItems
        : Array.isArray(raw.items)
          ? raw.items
          : [];
      const lines: ExternalOrderLine[] = rawOrderItems.map((entry) => {
        const it = asObj(entry);
        const itemPrice = asObj(it.ItemPrice);
        const qty = Number(it.QuantityOrdered || it.quantity || 1);
        const unitMinor = toMinor(itemPrice.Amount ?? it.price ?? 0);
        return {
          externalLineId: String(it.ASIN || it.SellerSKU || "AMZ-ITEM"),
          sku: String(it.SellerSKU || it.sku || "AMZ-SKU").toUpperCase(),
          variantTitle: String(it.Title || it.title || "Amazon Item"),
          quantity: qty,
          unitPriceMinor: unitMinor,
          totalPriceMinor: unitMinor * qty,
        };
      });

      return {
        externalId: String(raw.AmazonOrderId || raw.id || `AMZ-${Date.now()}`),
        storeId: String(raw.SellerId || "amazon_marketplace"),
        orderNumber: String(
          raw.AmazonOrderId || raw.orderNumber || `AMZ-${Date.now().toString().slice(-6)}`
        ),
        status: "paid",
        customerEmail: String(
          buyerInfo.BuyerEmail || raw.email || "amazon-buyer@marketplace.local"
        ),
        customerName: String(buyerInfo.BuyerName || addr.Name || "Amazon Customer"),
        currency: String(orderTotal.CurrencyCode || def?.defaultCurrency || "INR"),
        totalAmountMinor: totalMinor,
        placedAt: String(raw.PurchaseDate || new Date().toISOString()),
        shippingAddress: {
          address1: String(addr.AddressLine1 || "Amazon Verified Address"),
          city: String(addr.City || "Bengaluru"),
          province: String(addr.StateOrRegion || "KA"),
          postalCode: String(addr.PostalCode || "560001"),
          country: String(addr.CountryCode || "IN"),
        },
        lines,
      };
    }

    // Flipkart Seller Hub v3 / Meesho / Myntra / Ajio / Nykaa Indian marketplace payloads
    const addr = asObj(raw.shippingAddress || raw.deliveryAddress || raw.shipping_address);
    const rawItems = Array.isArray(raw.orderItems)
      ? raw.orderItems
      : Array.isArray(raw.items)
        ? raw.items
        : Array.isArray(raw.line_items)
          ? raw.line_items
          : [];
    const lines: ExternalOrderLine[] = rawItems.map((entry) => {
      const it = asObj(entry);
      const priceComponents = asObj(it.priceComponents);
      const qty = Number(it.quantity || 1);
      const unitMinor = toMinor(priceComponents.sellingPrice ?? it.sellingPrice ?? it.price ?? 0);
      return {
        externalLineId: String(it.orderItemId || it.id || it.sku || "ITEM"),
        sku: String(it.sku || it.merchantSku || it.fsn || "SKU-DEFAULT").toUpperCase(),
        variantTitle: String(it.title || it.productName || "Marketplace Product"),
        quantity: qty,
        unitPriceMinor: unitMinor,
        totalPriceMinor: unitMinor * qty,
      };
    });

    const topPriceComponents = asObj(raw.priceComponents);
    const totalMinor =
      toMinor(topPriceComponents.totalPrice ?? raw.totalAmount ?? raw.total ?? 0) ||
      lines.reduce((sum, l) => sum + l.unitPriceMinor * l.quantity, 0);

    return {
      externalId: String(
        raw.orderId || raw.subOrderId || raw.id || `${platform.toUpperCase()}-${Date.now()}`
      ),
      storeId: String(raw.sellerId || `${platform}_marketplace`),
      orderNumber: String(
        raw.orderNumber ||
          raw.orderId ||
          raw.subOrderNumber ||
          `${platform.slice(0, 3).toUpperCase()}-${Math.floor(100000 + Math.random() * 899999)}`
      ),
      status: "paid",
      customerEmail: String(
        raw.customerEmail || raw.email || `${platform}-buyer@marketplace.local`
      ),
      customerName: String(raw.customerName || addr.name || `${def?.shortName || platform} Buyer`),
      currency: String(raw.currency || def?.defaultCurrency || "USD"),
      totalAmountMinor: totalMinor,
      placedAt: String(raw.orderDate || raw.createdAt || new Date().toISOString()),
      shippingAddress: {
        address1: String(addr.addressLine1 || addr.address1 || "Marketplace Verified Destination"),
        city: String(addr.city || (def?.defaultCurrency === "INR" ? "Mumbai" : "Austin")),
        province: String(addr.state || (def?.defaultCurrency === "INR" ? "MH" : "TX")),
        postalCode: String(
          addr.pincode ||
            addr.postalCode ||
            addr.zip ||
            (def?.defaultCurrency === "INR" ? "400001" : "78701")
        ),
        country: String(addr.country || (def?.defaultCurrency === "INR" ? "IN" : "US")),
      },
      lines,
    };
  }
}
