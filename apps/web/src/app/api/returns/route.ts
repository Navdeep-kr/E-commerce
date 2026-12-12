import { NextResponse } from "next/server";
import { z } from "zod";
import { ReturnsService, type ReturnItemInput } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { getServerSession, requireApiSession } from "@/lib/auth/session-server";
import { enforceRateLimit } from "@/lib/auth/rate-limit-response";

const createReturnSchema = z.object({
  orgSlug: z.string().optional(),
  orderNumber: z.string().min(1),
  customerName: z.string().optional().default("Customer"),
  customerEmail: z.string().optional().default("customer@example.com"),
  deliveryDateIso: z.string().min(1),
  resolution: z.enum(["refund", "exchange", "store_credit"]).optional().default("refund"),
  exchangeSku: z.string().optional(),
  items: z
    .array(
      z.object({
        orderItemId: z.string(),
        sku: z.string(),
        quantity: z.number().int().positive(),
        unitPriceMinor: z.number().int().nonnegative(),
        reason: z.enum(["wrong_size", "damaged", "not_as_described", "changed_mind", "defective"]),
        isFinalSale: z.boolean().optional(),
      })
    )
    .min(1),
  deductShipping: z.boolean().default(false),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const labelRma = searchParams.get("label");
  const isLookup = searchParams.get("lookup") === "1";

  if (labelRma) {
    const cleanRma = labelRma.replace(/[^A-Za-z0-9-_]/g, "");
    const html = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Return Label ${cleanRma}</title>
<style>body{font-family:monospace;padding:32px;color:#000;background:#fff} .box{border:3px solid #000;max-width:460px;padding:24px;border-radius:8px} h1{margin:0 0 8px;font-size:20px} .bar{border-top:2px solid #000;border-bottom:2px solid #000;padding:12px 0;margin:16px 0;font-size:18px;font-weight:bold;letter-spacing:2px}</style>
</head>
<body>
  <div class="box">
    <h1>PREPAID RETURN SHIPPING LABEL</h1>
    <div>Carrier: USPS Ground Advantage / Return Service</div>
    <div class="bar">RMA: ${cleanRma}</div>
    <div><strong>Return To:</strong> Storefront Ops Fulfillment Hub<br/>100 Warehouse Way, Receiving Dock R1<br/>Philadelphia, PA 19104</div>
    <p style="margin-top:20px;font-size:12px">Pack item(s) securely and affix this label to the outside of the parcel.</p>
  </div>
  <script>window.print && setTimeout(() => window.print(), 300);</script>
</body>
</html>`;
    return new NextResponse(html, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  if (isLookup) {
    const limited = await enforceRateLimit(
      request,
      "returns-lookup",
      20,
      10 * 60,
      "Too many return lookup attempts. Please wait and try again."
    );
    if (limited) return limited;

    const orgSlug = searchParams.get("orgSlug") || "";
    const orderNumber = (searchParams.get("orderNumber") || "").trim();
    const zip = (searchParams.get("zip") || "").trim();
    if (!orgSlug || !orderNumber) {
      return NextResponse.json(
        { error: "Organization and order number are required." },
        { status: 400 }
      );
    }
    await db.hydrateFromPostgresAsync();
    const org = db.getOrganizationBySlug(orgSlug);
    if (!org) {
      return NextResponse.json({ error: "Workspace organization not found." }, { status: 404 });
    }
    const orders = db.getOrders(org.id, 500);
    const matched = orders.find(
      (o) =>
        o.order_number.toLowerCase() === orderNumber.toLowerCase() ||
        o.id.toLowerCase() === orderNumber.toLowerCase()
    );
    if (!matched) {
      return NextResponse.json(
        { error: `Order "${orderNumber}" was not found. Please check your order number.` },
        { status: 404 }
      );
    }

    const sAddr = (matched.shipping_address || {}) as Record<string, string>;
    const bAddr = (matched.billing_address || {}) as Record<string, string>;
    const orderZip = (sAddr.postalCode || sAddr.zip || sAddr.pincode || "").trim();
    if (zip && orderZip && orderZip.toLowerCase() !== zip.toLowerCase()) {
      return NextResponse.json(
        { error: "Order number found, but the postal/zip code does not match our records." },
        { status: 404 }
      );
    }

    const details = db.getOrderWithDetails(org.id, matched.id);
    const lineItems =
      details?.meta?.lines && details.meta.lines.length > 0
        ? details.meta.lines.map((l) => ({
            orderItemId: l.id,
            sku: l.sku,
            title: l.title,
            priceMinor: l.unitPriceMinor,
            isFinalSale: false,
          }))
        : [
            {
              orderItemId: `item-${matched.id}`,
              sku: "GENERAL-ITEM",
              title: `Order ${matched.order_number} Item`,
              priceMinor: matched.total_minor,
              isFinalSale: false,
            },
          ];

    return NextResponse.json({
      success: true,
      order: {
        orderNumber: matched.order_number,
        orderDate: new Date(matched.placed_at).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
        deliveryDateIso: matched.placed_at || new Date(Date.now() - 5 * 86400000).toISOString(),
        customerName:
          sAddr.name ||
          `${sAddr.first_name || ""} ${sAddr.last_name || ""}`.trim() ||
          bAddr.name ||
          "Customer",
        customerEmail: bAddr.email || sAddr.email || "customer@example.com",
        items: lineItems,
      },
    });
  }

  const auth = await requireApiSession("returns", "view");
  if ("errorResponse" in auth) return auth.errorResponse;

  const returns = db.getReturns(auth.session.organizationId);
  return NextResponse.json({ returns });
}

export async function POST(request: Request) {
  try {
    const limited = await enforceRateLimit(
      request,
      "returns-create",
      30,
      15 * 60,
      "Too many return submission attempts. Please try again later."
    );
    if (limited) return limited;

    const body = await request.json();
    const parsed = createReturnSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid return request payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const {
      orgSlug,
      orderNumber,
      customerName,
      customerEmail,
      deliveryDateIso,
      resolution,
      exchangeSku,
      items,
      deductShipping,
    } = parsed.data;

    // Resolve tenant either from authenticated staff session or from customer-facing portal orgSlug
    const session = await getServerSession();
    if (!session) {
      await db.hydrateFromPostgresAsync();
    }
    const targetOrg = session?.organizationId
      ? db.getOrganizationById(session.organizationId)
      : orgSlug
        ? db.getOrganizationBySlug(orgSlug)
        : null;

    if (!targetOrg) {
      return NextResponse.json(
        { error: "Workspace organization could not be resolved." },
        { status: 401 }
      );
    }

    const eligibility = ReturnsService.validateReturnEligibility(deliveryDateIso);
    if (!eligibility.eligible) {
      return NextResponse.json({ error: eligibility.reason }, { status: 422 });
    }

    for (const it of items) {
      if (it.isFinalSale) {
        return NextResponse.json(
          { error: `Item ${it.sku} is marked Final Sale and cannot be returned.` },
          { status: 422 }
        );
      }
    }

    const refund = ReturnsService.calculateRefund(items as ReturnItemInput[], deductShipping);
    const bonusCreditMinor =
      resolution === "store_credit" ? Math.round(refund.netRefundMinor * 0.1) : 0;
    const primaryItem = items[0];

    const record = db.createReturn(targetOrg.id, {
      orderNumber,
      customerName,
      customerEmail,
      sku: primaryItem.sku,
      quantity: primaryItem.quantity,
      reason: primaryItem.reason,
      resolution,
      exchangeSku,
      bonusCreditMinor,
      refundAmountMinor: refund.netRefundMinor,
    });

    // If customer chose Instant Exchange, reserve the replacement SKU right away
    if (resolution === "exchange" && exchangeSku) {
      db.adjustInventory(targetOrg.id, exchangeSku, -primaryItem.quantity, "exchange_reservation");
    }
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      returnRecord: record,
      rmaNumber: record.rmaNumber,
      orderNumber,
      status: record.status,
      resolution,
      bonusCreditMinor,
      prepaidReturnLabelUrl: `/api/returns?label=${encodeURIComponent(record.rmaNumber)}`,
      refundSummary: refund,
      instructions:
        resolution === "exchange"
          ? `Instant exchange reserved for ${exchangeSku || primaryItem.sku}. Drop off your original item using ${record.rmaNumber}.`
          : resolution === "store_credit"
            ? `Store credit with +10% bonus ($${((refund.netRefundMinor + bonusCreditMinor) / 100).toFixed(2)}) will unlock upon carrier drop-off.`
            : "Affix the prepaid label to your original packaging and drop off at any USPS location.",
    });
  } catch (error) {
    console.error("Create return error:", error);
    return NextResponse.json({ error: "Failed to create return request" }, { status: 500 });
  }
}
