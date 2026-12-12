import { NextResponse } from "next/server";
import { ShopifyAdapter, WebhookPipeline } from "@storefront-ops/integrations";
import { db } from "@storefront-ops/db";

const pipeline = new WebhookPipeline();
const shopify = new ShopifyAdapter();

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const hmacHeader = request.headers.get("x-shopify-hmac-sha256") || "";
    const topicHeader = request.headers.get("x-shopify-topic") || "orders/create";
    const shopDomain = request.headers.get("x-shopify-shop-domain") || "";
    const eventIdHeader = request.headers.get("x-shopify-webhook-id") || `shp_${Date.now()}`;

    // Verify cryptographic signature (strictly required in production or when header is provided)
    if (process.env.NODE_ENV === "production" || hmacHeader) {
      if (!hmacHeader) {
        return NextResponse.json(
          { error: "Missing mandatory x-shopify-hmac-sha256 signature header" },
          { status: 401 }
        );
      }
      const isValid = shopify.verifyHmac(rawBody, hmacHeader);
      if (!isValid) {
        return NextResponse.json({ error: "Invalid HMAC signature" }, { status: 401 });
      }
    }

    const payload = JSON.parse(rawBody);
    await db.hydrateFromPostgresAsync();

    const holder: { createdOrder: ReturnType<typeof db.createOrder> | null } = {
      createdOrder: null,
    };

    const result = pipeline.ingestWebhook(
      {
        integrationId: shopDomain || "shopify_store_east",
        eventId: eventIdHeader,
        eventType: topicHeader.includes("order") ? "order.created" : "inventory.level_set",
        payload,
        receivedAtIso: new Date().toISOString(),
      },
      (p) => {
        const order = shopify.normalizeOrder(p);

        // Multi-tenant persistence: require matching store domain in production
        const targetOrg =
          db.getOrganizationByStoreDomain(shopDomain) ||
          (process.env.NODE_ENV !== "production"
            ? db.getOrganizationBySlug("acme-commerce")
            : null);
        if (!targetOrg) {
          throw new Error(`No workspace connected for Shopify domain "${shopDomain}"`);
        }
        const createdOrder = db.createOrder(targetOrg.id, {
          order_number: order.orderNumber,
          status: "paid",
          currency: order.currency,
          total_minor: order.totalAmountMinor,
          subtotal_minor: order.totalAmountMinor,
          payment_status: "paid",
          fulfillment_status: "unfulfilled",
          risk_level: "low",
          shipping_address: order.shippingAddress,
          placed_at: order.placedAt,
        });
        holder.createdOrder = createdOrder;

        return { order, createdOrder };
      }
    );

    await db.flushAsync();

    return NextResponse.json({
      success: true,
      topic: topicHeader,
      ingestionStatus: result.status,
      message: result.message,
      persistedOrderId: holder.createdOrder?.id,
    });
  } catch (error: unknown) {
    console.error("Shopify webhook error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Webhook processing failed" },
      { status: 500 }
    );
  }
}
