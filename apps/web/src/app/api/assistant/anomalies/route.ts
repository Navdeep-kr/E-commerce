import { requireApiSession } from "@/lib/auth/session-server";
import { AnomalyDetectionService, type AnomalyScanInput } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { NextRequest, NextResponse } from "next/server";

const anomalyService = new AnomalyDetectionService();

export async function GET(_req: NextRequest) {
  const auth = await requireApiSession("orders", "view");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const orders = db.getOrders(orgId, 200);
  const returns = db.getReturns(orgId);
  const inventory = db.getInventory(orgId);

  const returnsBySku = new Map<string, { count: number; reason: string }>();
  for (const r of returns) {
    const key = r.sku.toUpperCase();
    const prev = returnsBySku.get(key) || { count: 0, reason: r.reason };
    prev.count += r.quantity || 1;
    returnsBySku.set(key, prev);
  }

  const skuReturns = Array.from(returnsBySku.entries()).map(([sku, info]) => {
    const inv = inventory.find((i) => i.sku.toUpperCase() === sku);
    return {
      sku,
      name: inv?.title || sku,
      unitsShipped30d: Math.max(10, info.count * 4),
      unitsReturned30d: info.count,
      primaryReturnReason: info.reason.replace(/_/g, " "),
    };
  });

  const failedPayments = orders.filter((o) =>
    ["failed", "voided", "pending"].includes(o.payment_status)
  ).length;

  const fulfillmentOrders = orders
    .filter((o) => ["paid", "ready_to_pack", "unfulfilled"].includes(o.status))
    .slice(0, 10)
    .map((o) => ({
      orderId: o.id,
      orderNumber: o.order_number,
      status: o.status,
      slaDeadline: o.placed_at || o.created_at,
      carrier: "Primary Carrier",
    }));

  const velocityChecks = inventory
    .filter((i) => i.available <= i.reorder_point)
    .slice(0, 5)
    .map((i) => ({
      sku: i.sku,
      name: i.title,
      unitsSoldLast24h: Math.max(4, i.committed + 4),
      dailyAverage30d: 1,
      availableStock: i.available,
    }));

  const scanInput: AnomalyScanInput = {
    skuReturns,
    paymentEvents: {
      totalAttempts24h: Math.max(1, orders.length),
      failedAttempts24h: failedPayments,
      primaryDeclineCode: failedPayments > 0 ? "card_declined" : "none",
    },
    fulfillmentOrders,
    velocityChecks,
  };

  const anomalies = anomalyService.scan(scanInput);
  return NextResponse.json({
    anomalies,
    count: anomalies.length,
    scannedAt: new Date().toISOString(),
  });
}
