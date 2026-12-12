/**
 * Storefront Ops Core: Marketing Channels Catalog & Helpers
 * Covers Paid Social & Search, Marketplace Ad Networks, WhatsApp/Email CRM, and Analytics/Affiliates.
 */

export type MarketingChannelPlatform =
  | "meta_ads"
  | "google_ads"
  | "amazon_ads"
  | "flipkart_ads"
  | "meesho_ads"
  | "tiktok_ads"
  | "pinterest_ads"
  | "whatsapp_business"
  | "klaviyo"
  | "mailchimp"
  | "ga4"
  | "affiliate_creators";

export type MarketingChannelCategory =
  "paid_social_search" | "marketplace_ads" | "messaging_crm" | "analytics_affiliates";

export interface MarketingChannelDefinition {
  id: MarketingChannelPlatform;
  name: string;
  shortName: string;
  category: MarketingChannelCategory;
  region: string;
  description: string;
  capabilities: string[];
  accountIdLabel: string;
  accountIdPlaceholder: string;
  tokenLabel: string;
  tokenPlaceholder: string;
  defaultUtmSource: string;
  defaultUtmMedium: string;
  trackingModes: string[];
}

export const MARKETING_CHANNEL_CATALOG: MarketingChannelDefinition[] = [
  {
    id: "meta_ads",
    name: "Meta Ads (Instagram & Facebook)",
    shortName: "Meta Ads",
    category: "paid_social_search",
    region: "Global",
    description:
      "Sync campaign spend, Meta Conversion API (CAPI) purchase events, and Catalog Advantage+ ROAS.",
    capabilities: ["Meta CAPI", "Dynamic Product Ads", "ROAS Attribution"],
    accountIdLabel: "Meta Ad Account ID",
    accountIdPlaceholder: "e.g. act_10492038491",
    tokenLabel: "System User Access Token (Optional)",
    tokenPlaceholder: "EAABsbCS1iHg...",
    defaultUtmSource: "instagram",
    defaultUtmMedium: "paid_social",
    trackingModes: ["Server CAPI + Pixel", "Pixel Only"],
  },
  {
    id: "google_ads",
    name: "Google Ads & Shopping",
    shortName: "Google Ads",
    category: "paid_social_search",
    region: "Global",
    description:
      "Import Search, Performance Max (PMax), and Merchant Center Shopping spend with enhanced conversions.",
    capabilities: ["PMax & Shopping", "Merchant Feed", "Enhanced Conversions"],
    accountIdLabel: "Google Ads Customer ID",
    accountIdPlaceholder: "e.g. 482-910-3341",
    tokenLabel: "OAuth Refresh Token (Optional)",
    tokenPlaceholder: "1//0gL9x...",
    defaultUtmSource: "google",
    defaultUtmMedium: "cpc",
    trackingModes: ["Enhanced Conversions + Gtag", "Auto-Tagging (GCLID)"],
  },
  {
    id: "amazon_ads",
    name: "Amazon Ads (Sponsored Products)",
    shortName: "Amazon Ads",
    category: "marketplace_ads",
    region: "IN / US / EU",
    description:
      "Track Sponsored Products, Sponsored Brands, ACOS/TACOS efficiency, and SKU-level marketplace ad spend.",
    capabilities: ["Sponsored Products", "ACOS / TACOS", "Keyword Attribution"],
    accountIdLabel: "Amazon Advertising Profile ID",
    accountIdPlaceholder: "e.g. 2910485712049",
    tokenLabel: "Advertising API Token (Optional)",
    tokenPlaceholder: "Atzr|IwEBIA...",
    defaultUtmSource: "amazon_ads",
    defaultUtmMedium: "marketplace_cpc",
    trackingModes: ["Amazon Attribution API", "SP Report Sync"],
  },
  {
    id: "flipkart_ads",
    name: "Flipkart Ads (PLA & PCA)",
    shortName: "Flipkart Ads",
    category: "marketplace_ads",
    region: "India",
    description:
      "Monitor Product Listing Ads (PLA) ROI, Smart ROI budgets, and Big Billion / Festive campaign pacing.",
    capabilities: ["PLA Campaigns", "Festive Pacing", "Category ROI"],
    accountIdLabel: "Flipkart Advertiser / Seller ID",
    accountIdPlaceholder: "e.g. FK-ADV-88219",
    tokenLabel: "Flipkart Ads Token (Optional)",
    tokenPlaceholder: "fk_ads_live_...",
    defaultUtmSource: "flipkart_ads",
    defaultUtmMedium: "marketplace_pla",
    trackingModes: ["Flipkart PLA Sync", "Manual Campaign Log"],
  },
  {
    id: "meesho_ads",
    name: "Meesho Catalog Ads",
    shortName: "Meesho Ads",
    category: "marketplace_ads",
    region: "India",
    description:
      "Measure Meesho catalog boost ROI net of COD RTO returns to prevent unprofitable ad scaling.",
    capabilities: ["Catalog Boost", "Net-of-RTO ROAS", "Daily Spend Cap"],
    accountIdLabel: "Meesho Supplier Ad ID",
    accountIdPlaceholder: "e.g. MSH-ADS-4412",
    tokenLabel: "Meesho Ads API Key (Optional)",
    tokenPlaceholder: "msh_ads_...",
    defaultUtmSource: "meesho_ads",
    defaultUtmMedium: "catalog_ads",
    trackingModes: ["RTO-Adjusted Attribution", "Daily Spend Sync"],
  },
  {
    id: "tiktok_ads",
    name: "TikTok Ads Manager",
    shortName: "TikTok Ads",
    category: "paid_social_search",
    region: "US / UK / SEA",
    description:
      "Track Spark Ads, Video Shopping Ads, and creator-led viral campaign CAC via Events API.",
    capabilities: ["Events API", "Spark Ads", "Viral CAC Tracking"],
    accountIdLabel: "TikTok Advertiser ID",
    accountIdPlaceholder: "e.g. 7192837465102",
    tokenLabel: "Events API Access Token (Optional)",
    tokenPlaceholder: "tt_events_...",
    defaultUtmSource: "tiktok",
    defaultUtmMedium: "paid_social",
    trackingModes: ["TikTok Events API", "Pixel Tracking"],
  },
  {
    id: "pinterest_ads",
    name: "Pinterest Ads & Catalogs",
    shortName: "Pinterest",
    category: "paid_social_search",
    region: "Global",
    description:
      "Promote visual lookbooks and seasonal collections with Pinterest Conversion API and catalog pins.",
    capabilities: ["Catalog Pins", "Conversions API", "Visual Discovery"],
    accountIdLabel: "Pinterest Ad Account ID",
    accountIdPlaceholder: "e.g. 549755813912",
    tokenLabel: "Conversion Token (Optional)",
    tokenPlaceholder: "pina_...",
    defaultUtmSource: "pinterest",
    defaultUtmMedium: "paid_social",
    trackingModes: ["Pinterest CAPI", "Pin Tag"],
  },
  {
    id: "whatsapp_business",
    name: "WhatsApp Business API (CRM)",
    shortName: "WhatsApp CRM",
    category: "messaging_crm",
    region: "India & Global",
    description:
      "Automate abandoned cart nudges, COD order confirmations, and broadcast drops via Wati, Interakt, or Meta Cloud.",
    capabilities: ["Cart Recovery", "Broadcast Campaigns", "COD Confirmation"],
    accountIdLabel: "WABA Phone / Account ID",
    accountIdPlaceholder: "e.g. +91-98200-11223 / WABA-901",
    tokenLabel: "WhatsApp Cloud / BSP Token (Optional)",
    tokenPlaceholder: "waba_live_...",
    defaultUtmSource: "whatsapp",
    defaultUtmMedium: "crm_broadcast",
    trackingModes: ["Meta Cloud API", "BSP Webhook (Wati/Interakt)"],
  },
  {
    id: "klaviyo",
    name: "Klaviyo Email & SMS Flows",
    shortName: "Klaviyo",
    category: "messaging_crm",
    region: "Global",
    description:
      "Attribute revenue from welcome series, VIP win-back flows, and restock alerts directly to customer LTV.",
    capabilities: ["Lifecycle Flows", "VIP Segments", "Flow Revenue Sync"],
    accountIdLabel: "Klaviyo Public Site ID",
    accountIdPlaceholder: "e.g. XyZ91k",
    tokenLabel: "Private API Key (Optional)",
    tokenPlaceholder: "pk_xxxxxxxxxxxx",
    defaultUtmSource: "klaviyo",
    defaultUtmMedium: "email",
    trackingModes: ["Server Events + UTM", "Campaign Revenue Pull"],
  },
  {
    id: "mailchimp",
    name: "Mailchimp Campaigns",
    shortName: "Mailchimp",
    category: "messaging_crm",
    region: "Global",
    description:
      "Sync newsletter promo performance, subscriber lists, and coupon redemption attribution.",
    capabilities: ["Newsletter ROI", "Audience Sync", "Promo Tracking"],
    accountIdLabel: "Mailchimp Server / Audience ID",
    accountIdPlaceholder: "e.g. us14-aud-9821",
    tokenLabel: "Mailchimp API Key (Optional)",
    tokenPlaceholder: "mc_api_...",
    defaultUtmSource: "mailchimp",
    defaultUtmMedium: "email",
    trackingModes: ["E-Commerce Link API", "UTM Tracking"],
  },
  {
    id: "ga4",
    name: "Google Analytics 4 (GA4)",
    shortName: "GA4",
    category: "analytics_affiliates",
    region: "Global",
    description:
      "Stream server-side purchase events via Measurement Protocol and reconcile multi-touch funnels.",
    capabilities: ["Measurement Protocol", "Funnel Sync", "Multi-Touch"],
    accountIdLabel: "GA4 Measurement ID",
    accountIdPlaceholder: "e.g. G-8K29XM41LP",
    tokenLabel: "API Secret (Optional)",
    tokenPlaceholder: "ga4_secret_...",
    defaultUtmSource: "ga4_direct",
    defaultUtmMedium: "organic_referral",
    trackingModes: ["Measurement Protocol (Server)", "Client Gtag"],
  },
  {
    id: "affiliate_creators",
    name: "Creator & Influencer Affiliates",
    shortName: "Affiliates",
    category: "analytics_affiliates",
    region: "India & Global",
    description:
      "Track Instagram/YouTube creator promo codes, payout commissions, and influencer referral ROAS.",
    capabilities: ["Creator Codes", "Commission Ledger", "Referral Links"],
    accountIdLabel: "Program / Network Handle",
    accountIdPlaceholder: "e.g. acme-creator-club",
    tokenLabel: "Partner Webhook Secret (Optional)",
    tokenPlaceholder: "aff_sec_...",
    defaultUtmSource: "creator_affiliate",
    defaultUtmMedium: "affiliate",
    trackingModes: ["Coupon + UTM Hybrid", "Referral Link Only"],
  },
];

export class MarketingChannelDirectory {
  static getCatalog(): MarketingChannelDefinition[] {
    return MARKETING_CHANNEL_CATALOG;
  }

  static getDefinition(platform: MarketingChannelPlatform): MarketingChannelDefinition | undefined {
    return MARKETING_CHANNEL_CATALOG.find((item) => item.id === platform);
  }
}
