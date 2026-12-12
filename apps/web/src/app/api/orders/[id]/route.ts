import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiSession("orders", "view");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const { id } = await context.params;
  const details = db.getOrderWithDetails(orgId, id);
  if (!details) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const { order, meta, customer } = details;
  const sAddr = (order.shipping_address || {}) as Record<string, string | undefined>;
  const bAddr = (order.billing_address || {}) as Record<string, string | undefined>;
  const netRevenue = Math.max(0, order.total_minor - meta.refunded_minor);
  const netProfitMinor =
    netRevenue - meta.cogs_minor - meta.shipping_cost_minor - meta.payment_fee_minor;
  const marginPct = netRevenue > 0 ? Math.round((netProfitMinor / netRevenue) * 1000) / 10 : 0;

  return NextResponse.json({
    order: {
      id: order.id,
      orderNumber: order.order_number,
      channel: meta.channel,
      locationName: meta.location_name,
      paymentTerms: meta.payment_terms || "due_on_receipt",
      status: order.status,
      paymentStatus: order.payment_status,
      fulfillmentStatus: order.fulfillment_status,
      riskLevel: order.risk_level,
      placedAt: order.placed_at,
      currency: order.currency || "USD",
      subtotalMinor: order.subtotal_minor,
      discountMinor: order.discount_minor,
      shippingMinor: order.shipping_minor,
      taxMinor: order.tax_minor,
      totalMinor: order.total_minor,
      trackingNumber: meta.tracking_number,
      carrier: meta.carrier,
      labelUrl: meta.label_url,
      unitEconomics: {
        revenueMinor: netRevenue,
        cogsMinor: meta.cogs_minor,
        shippingCostMinor: meta.shipping_cost_minor,
        paymentFeeMinor: meta.payment_fee_minor,
        refundedMinor: meta.refunded_minor,
        netProfitMinor,
        marginPct,
      },
      customer,
      shippingAddress: {
        firstName: sAddr.firstName || customer.name.split(" ")[0] || "Customer",
        lastName: sAddr.lastName || customer.name.split(" ").slice(1).join(" ") || "",
        address1: sAddr.address1 || "742 Evergreen Terrace",
        city: sAddr.city || "Springfield",
        province: sAddr.province || "OR",
        postalCode: sAddr.postalCode || sAddr.zip || "97477",
        country: sAddr.country || "US",
      },
      billingAddress: {
        firstName: bAddr.firstName || customer.name.split(" ")[0] || "Customer",
        lastName: bAddr.lastName || customer.name.split(" ").slice(1).join(" ") || "",
        address1: bAddr.address1 || sAddr.address1 || "742 Evergreen Terrace",
        city: bAddr.city || sAddr.city || "Springfield",
        province: bAddr.province || sAddr.province || "OR",
        postalCode: bAddr.postalCode || sAddr.postalCode || "97477",
        country: bAddr.country || sAddr.country || "US",
      },
      lines: meta.lines,
      timeline: meta.timeline,
      internalNotes: meta.internalNotes,
      shipments: meta.shipments,
    },
  });
}

const patchOrderSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update_address"),
    shippingAddress: z.object({
      address1: z.string().min(1),
      city: z.string().min(1),
      postalCode: z.string().min(1),
      country: z.string().min(2),
    }),
  }),
  z.object({
    action: z.literal("add_note"),
    text: z.string().min(1),
  }),
  z.object({
    action: z.literal("split_shipment"),
    lineIds: z.array(z.string()).min(1),
  }),
]);

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiSession("orders", "edit");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const { id } = await context.params;
  try {
    const body = await request.json();
    const parsed = patchOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid order update payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const updated = db.saveOrderMetadata(orgId, id, (meta, order) => {
      if (parsed.data.action === "update_address") {
        order.shipping_address = {
          ...(order.shipping_address || {}),
          ...parsed.data.shippingAddress,
        };
        meta.timeline.unshift({
          id: `ev-${Date.now()}`,
          event: `Shipping destination updated to ${parsed.data.shippingAddress.address1}, ${parsed.data.shippingAddress.city}`,
          time: "Just now",
          user: auth.session.fullName,
        });
      } else if (parsed.data.action === "add_note") {
        meta.internalNotes.unshift({
          id: `note-${Date.now()}`,
          author: auth.session.fullName,
          text: parsed.data.text.trim(),
          time: "Just now",
        });
      } else if (parsed.data.action === "split_shipment") {
        meta.timeline.unshift({
          id: `ev-${Date.now()}`,
          event: `Order split into Shipment #1 (Immediate: ${parsed.data.lineIds.length} SKU(s)) & Shipment #2 (Backorder)`,
          time: "Just now",
          user: auth.session.fullName,
        });
      }
    });

    if (!updated) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, order: updated.order, meta: updated.meta });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update order" },
      { status: 500 }
    );
  }
}
