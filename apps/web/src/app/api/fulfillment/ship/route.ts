import { NextResponse } from "next/server";
import { z } from "zod";
import { createShippingAdapter, EmailMessagingAdapter } from "@storefront-ops/integrations";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

const shipSchema = z.object({
  orderId: z.string().min(1),
  rateId: z.string().min(1),
});

export async function POST(request: Request) {
  const auth = await requireApiSession("fulfillment", "edit");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  try {
    const body = await request.json();
    const parsed = shipSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid ship payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const { orderId, rateId } = parsed.data;
    const adapter = createShippingAdapter();

    // 1. Purchase real or self-hosted 4x6 shipping label
    const label = await adapter.buyLabel(rateId);
    const resolvedLabelUrl = label.labelUrl.startsWith("/api/fulfillment/label")
      ? `${label.labelUrl}&order=${encodeURIComponent(orderId)}`
      : label.labelUrl;

    // 2. Closed-loop DB transition: mark shipped, deduct committed stock, log movement & accounting COGS/postage
    const updated = db.completeOrderShipment(orgId, orderId, {
      id: label.shipmentId,
      carrier: label.carrier,
      service: label.service,
      trackingNumber: label.trackingNumber,
      labelUrl: resolvedLabelUrl,
      costMinor: label.costMinor,
      actorName: auth.session.fullName,
    });
    await db.flushAsync();

    // 3. Dispatch customer shipping confirmation email if RESEND_API_KEY is configured
    const customerEmail = updated?.order?.billing_address
      ? (updated.order.billing_address as Record<string, string>).email ||
        (updated.order.shipping_address as Record<string, string>)?.email
      : undefined;

    if (customerEmail && process.env.RESEND_API_KEY) {
      const mailer = new EmailMessagingAdapter(process.env.RESEND_API_KEY);
      const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
      const trackUrl = `${appUrl}/${auth.session.organizationSlug}/track?order=${encodeURIComponent(
        updated?.order.order_number || orderId
      )}`;
      await mailer.sendEmail({
        to: customerEmail,
        subject: `Your order ${updated?.order.order_number || orderId} has shipped!`,
        html: `<p>Good news! Your order has shipped via <strong>${label.carrier}</strong>.</p><p>Tracking Number: <strong>${label.trackingNumber}</strong></p><p><a href="${trackUrl}">Track live delivery</a></p>`,
        text: `Order shipped via ${label.carrier}. Tracking: ${label.trackingNumber}. Track here: ${trackUrl}`,
      });
    }

    return NextResponse.json({
      success: true,
      orderId: updated?.order.order_number || orderId,
      status: "shipped",
      closedLoopSynced: Boolean(updated),
      shipment: {
        id: label.shipmentId,
        carrier: label.carrier,
        service: label.service,
        trackingNumber: label.trackingNumber,
        labelUrl: resolvedLabelUrl,
        costMinor: label.costMinor,
      },
      message: `Order ${updated?.order.order_number || orderId} packed, inventory deducted, ledger posted, and marked SHIPPED (${label.trackingNumber}).`,
    });
  } catch (error) {
    console.error("Ship error:", error);
    return NextResponse.json({ error: "Failed to purchase label and ship" }, { status: 500 });
  }
}
