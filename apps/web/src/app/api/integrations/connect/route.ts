import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@storefront-ops/db";
import { MarketplaceAdapter } from "@storefront-ops/integrations";
import { requireApiSession } from "@/lib/auth/session-server";

const connectSchema = z.object({
  platform: z.enum([
    "amazon",
    "flipkart",
    "meesho",
    "myntra",
    "ajio",
    "nykaa",
    "ebay",
    "etsy",
    "walmart",
    "tiktok_shop",
    "shopify",
    "woocommerce",
    "carrier",
    "stripe",
  ]),
  name: z.string().min(1, "Channel name is required"),
  sellerId: z.string().optional(),
  marketplaceRegion: z.string().optional(),
  shopDomain: z.string().optional(),
  storeUrl: z.string().optional(),
  apiKey: z.string().optional(),
  consumerKey: z.string().optional(),
  consumerSecret: z.string().optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiSession("integrations", "create");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = connectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid channel configuration payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const {
      platform,
      name,
      sellerId,
      marketplaceRegion,
      shopDomain,
      storeUrl,
      apiKey,
      consumerKey,
      consumerSecret,
    } = parsed.data;

    let cleanDomain = shopDomain?.trim();
    if (platform === "shopify") {
      if (!cleanDomain) {
        return NextResponse.json(
          { error: "Shopify .myshopify.com domain is required" },
          { status: 400 }
        );
      }
      cleanDomain = cleanDomain.replace(/^https?:\/\//, "").replace(/\/$/, "");
      if (!cleanDomain.includes(".")) {
        cleanDomain = `${cleanDomain}.myshopify.com`;
      }
    }

    let cleanUrl = storeUrl?.trim();
    if (platform === "woocommerce") {
      if (!cleanUrl) {
        return NextResponse.json({ error: "WooCommerce Store URL is required" }, { status: 400 });
      }
      if (!cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://")) {
        cleanUrl = `https://${cleanUrl}`;
      }
    }

    const isMarketplace = !["shopify", "woocommerce", "stripe", "carrier"].includes(platform);
    if (isMarketplace && !sellerId?.trim()) {
      const def = MarketplaceAdapter.getDefinition(platform);
      return NextResponse.json(
        {
          error: `${def?.sellerIdLabel || "Seller / Supplier ID"} is required for ${platform.toUpperCase()}.`,
        },
        { status: 400 }
      );
    }

    const store = db.createStore({
      organizationId: auth.session.organizationId,
      platform,
      name: name.trim(),
      shopDomain: cleanDomain,
      storeUrl: cleanUrl,
      sellerId: sellerId?.trim(),
      marketplaceRegion: marketplaceRegion?.trim(),
      apiKey: apiKey || (consumerKey ? `${consumerKey}:${consumerSecret}` : undefined),
    });
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      message: `Connected ${store.name} (${platform.toUpperCase()})! Orders and inventory sync are now active.`,
      store,
    });
  } catch (error) {
    console.error("Integrations connect error:", error);
    return NextResponse.json({ error: "Failed to connect sales channel" }, { status: 500 });
  }
}
