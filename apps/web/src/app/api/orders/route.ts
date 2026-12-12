import { NextResponse } from "next/server";
import { z } from "zod";
import { OrderEngine, IdempotencyGuard, type OrderStatus } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

const createOrderSchema = z.object({
  idempotencyKey: z.string().min(1),
  customerEmail: z.string().email(),
  customerName: z.string().min(1),
  channel: z.string().default("Manual / Phone Order"),
  locationName: z.string().optional().default("East Coast DC"),
  paymentTerms: z.enum(["due_on_receipt", "net_15", "net_30"]).optional().default("due_on_receipt"),
  lines: z
    .array(
      z.object({
        sku: z.string().min(1),
        variantTitle: z.string().optional(),
        quantity: z.number().int().positive(),
        unitPriceMinor: z.number().int().nonnegative(),
      })
    )
    .min(1),
  discountMinor: z.number().int().nonnegative().default(0),
  shippingMinor: z.number().int().nonnegative().default(0),
  taxBasisPoints: z.number().int().nonnegative().default(0),
  shippingAddress: z.object({
    address1: z.string().min(1),
    city: z.string().min(1),
    postalCode: z.string().min(1),
    country: z.string().min(2),
  }),
  billingAddress: z.object({
    address1: z.string().min(1),
    city: z.string().min(1),
    postalCode: z.string().min(1),
    country: z.string().min(2),
  }),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.toLowerCase() || "";
  const status = searchParams.get("status");
  const risk = searchParams.get("risk");
  const page = parseInt(searchParams.get("page") || "1", 10);
  const pageSize = parseInt(searchParams.get("pageSize") || "20", 10);

  const auth = await requireApiSession("orders", "view");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const dbOrders = db.getOrders(orgId, 250);

  let filtered = dbOrders.map((o, idx) => {
    const sAddr = (o.shipping_address || {}) as Record<string, unknown>;
    const bAddr = (o.billing_address || {}) as Record<string, unknown>;
    const custName =
      String(sAddr.name || "") ||
      `${String(sAddr.first_name || "")} ${String(sAddr.last_name || "")}`.trim() ||
      String(bAddr.name || "") ||
      `Customer ${idx + 1}`;
    const custEmail = String(bAddr.email || sAddr.email || "customer@example.com");

    return {
      id: o.id,
      orderNumber: o.order_number,
      customerName: custName,
      customerEmail: custEmail,
      channel: String(sAddr.channel || (idx % 3 === 0 ? "WooCommerce UK" : "Shopify US")),
      status: o.status,
      paymentStatus: o.payment_status,
      fulfillmentStatus: o.fulfillment_status,
      totalMinor: o.total_minor,
      currency: o.currency || "USD",
      itemsCount: 1,
      riskLevel: o.risk_level,
      shippingMethod: idx % 2 === 0 ? "USPS Priority Mail" : "UPS Ground",
      placedAt: o.placed_at || o.created_at,
      tags: o.tags || [],
    };
  });

  if (q) {
    filtered = filtered.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q)
    );
  }

  if (status && status !== "all") {
    filtered = filtered.filter((o) => o.status === status);
  }

  if (risk && risk !== "all") {
    filtered = filtered.filter((o) => o.riskLevel === risk);
  }

  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);

  return NextResponse.json({
    items,
    total: filtered.length,
    page,
    pageSize,
    totalPages: Math.ceil(filtered.length / pageSize) || 1,
  });
}

export async function POST(request: Request) {
  try {
    const auth = await requireApiSession("orders", "create");
    if ("errorResponse" in auth) return auth.errorResponse;
    const orgId = auth.session.organizationId;

    const body = await request.json();
    const parsed = createOrderSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const data = parsed.data;

    // Idempotency check: prevent duplicate creations from retry storms
    const reservation = IdempotencyGuard.checkAndReserve(data.idempotencyKey, `ord_${Date.now()}`);
    if (reservation.isDuplicate) {
      const existing = db.getOrders(orgId).find((o) => o.id === reservation.existingOrderId);
      return NextResponse.json(
        {
          success: true,
          message: "Order already exists (idempotent replay)",
          order: existing,
        },
        { status: 200 }
      );
    }

    // Exact totals calculation
    const totals = OrderEngine.calculateTotals(
      data.lines,
      data.discountMinor,
      data.shippingMinor,
      data.taxBasisPoints
    );

    // Risk evaluation
    const risk = OrderEngine.evaluateRisk({
      orderTotalMinor: totals.totalMinor,
      billingAddress: data.billingAddress,
      shippingAddress: data.shippingAddress,
      customerPreviousOrdersCount: 1,
      failedPaymentAttemptsCount: 0,
      email: data.customerEmail,
    });

    const statusValue: OrderStatus = risk.recommendation === "auto_hold" ? "on_hold" : "paid";

    const newOrder = db.createOrder(orgId, {
      id: reservation.existingOrderId || `ord_${Date.now()}`,
      order_number: `ORD-${Math.floor(10000 + Math.random() * 90000)}`,
      status: statusValue,
      currency: totals.currency,
      subtotal_minor: totals.subtotalMinor,
      discount_minor: totals.discountMinor,
      shipping_minor: totals.shippingMinor,
      tax_minor: totals.taxMinor,
      total_minor: totals.totalMinor,
      payment_status: "paid",
      fulfillment_status: "unfulfilled",
      risk_level: risk.riskLevel,
      shipping_address: {
        ...data.shippingAddress,
        name: data.customerName,
        email: data.customerEmail,
        channel: data.channel,
      },
      billing_address: {
        ...data.billingAddress,
        name: data.customerName,
        email: data.customerEmail,
      },
      placed_at: new Date().toISOString(),
      tags: risk.flags.length > 0 ? ["risk-review"] : ["manual-order"],
    });

    db.commitOrderInventoryAndLedger(
      orgId,
      newOrder,
      data.lines.map((l, idx) => ({
        id: `line-${Date.now()}-${idx}`,
        sku: l.sku,
        title: l.variantTitle || l.sku,
        variantTitle: l.variantTitle,
        quantity: l.quantity,
        fulfilledQuantity: 0,
        returnedQuantity: 0,
        unitPriceMinor: l.unitPriceMinor,
        totalPriceMinor: l.unitPriceMinor * l.quantity,
      })),
      data.channel,
      data.locationName,
      data.paymentTerms
    );
    await db.flushAsync();

    return NextResponse.json(
      {
        success: true,
        order: newOrder,
        riskAssessment: risk,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Order creation error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
