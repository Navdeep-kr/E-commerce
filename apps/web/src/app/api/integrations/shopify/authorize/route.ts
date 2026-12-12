import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { ShopifyAdapter } from "@storefront-ops/integrations";
import { signOAuthState } from "@/lib/auth/session";
import { requireApiSession } from "@/lib/auth/session-server";

const shopify = new ShopifyAdapter();

export async function GET(request: Request) {
  const auth = await requireApiSession("integrations", "create");
  if ("errorResponse" in auth) return auth.errorResponse;
  const session = auth.session;

  try {
    const { searchParams } = new URL(request.url);
    let shop = searchParams.get("shop")?.trim() || "";
    const demo = searchParams.get("demo") === "true";

    const orgSlug = session.organizationSlug;

    if (!shop) {
      return NextResponse.json(
        { error: 'Missing required "shop" parameter (e.g. your-store.myshopify.com)' },
        { status: 400 }
      );
    }

    // Clean and validate shop domain
    shop = shop.replace(/^https?:\/\//, "").replace(/\/$/, "");
    if (!shop.includes(".")) {
      shop = `${shop}.myshopify.com`;
    }

    const state = signOAuthState({
      orgSlug,
      orgId: session.organizationId,
      nonce: randomBytes(16).toString("hex"),
      issuedAt: Date.now(),
    });

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const redirectUri = `${appUrl}/api/integrations/shopify/callback`;

    // Demo/Sandbox fallback allows 1-click test simulation without requiring live Shopify Partner App credentials
    const isLive = process.env.SHOPIFY_API_KEY && !process.env.SHOPIFY_API_KEY.includes("mock");
    if (demo || !isLive) {
      const mockCallbackUrl = new URL("/api/integrations/shopify/callback", appUrl);
      mockCallbackUrl.searchParams.set("code", `shp_code_${randomBytes(8).toString("hex")}`);
      mockCallbackUrl.searchParams.set("shop", shop);
      mockCallbackUrl.searchParams.set("state", state);
      return NextResponse.redirect(mockCallbackUrl);
    }

    const authUrl = shopify.getAuthorizationUrl(shop, redirectUri, state);
    return NextResponse.redirect(authUrl);
  } catch (error: unknown) {
    console.error("Shopify OAuth authorization error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "OAuth authorization failed" },
      { status: 500 }
    );
  }
}
