import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AnalyticsService,
  METRIC_DICTIONARY,
  type ReportQueryDefinition,
} from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

const queryDefSchema = z.object({
  organizationId: z.string().optional(),
  dimensions: z.array(z.enum(["date_day", "channel", "sku", "customer_segment", "order_status"])),
  metrics: z.array(z.string()),
  startDateIso: z.string().default("2026-10-01T00:00:00Z"),
  endDateIso: z.string().default("2026-10-31T23:59:59Z"),
  limit: z.number().int().positive().optional().default(50),
});

export async function POST(request: Request) {
  const auth = await requireApiSession("reports", "view");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  try {
    const body = await request.json();
    const parsed = queryDefSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid report query definition", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const compiled = AnalyticsService.compileSafeQuery({
      ...parsed.data,
      organizationId: orgId,
    } as ReportQueryDefinition);

    const primaryDim = parsed.data.dimensions[0] || "channel";
    const orders = db.getOrders(orgId, 500);
    const customers = db.getCustomers(orgId);

    const groups = new Map<string, { net_sales: number; orders_count: number; refunds: number }>();

    for (const ord of orders) {
      const details = db.getOrderWithDetails(orgId, ord.id);
      const sAddr = (ord.shipping_address || {}) as Record<string, string>;
      const channelName = details?.meta?.channel || sAddr.channel || "Direct Storefront";
      const refundMinor = details?.meta?.refunded_minor || 0;
      const netMinor = Math.max(0, ord.total_minor - refundMinor);

      if (primaryDim === "sku") {
        const lines = details?.meta?.lines || [{ sku: "GENERAL", totalPriceMinor: netMinor }];
        for (const l of lines) {
          const cur = groups.get(l.sku) || { net_sales: 0, orders_count: 0, refunds: 0 };
          cur.net_sales += l.totalPriceMinor;
          cur.orders_count += 1;
          groups.set(l.sku, cur);
        }
        continue;
      }

      let groupKey = channelName;
      if (primaryDim === "order_status") {
        groupKey = ord.status;
      } else if (primaryDim === "date_day") {
        groupKey = (ord.placed_at || ord.created_at || "").slice(0, 10) || "Unknown";
      } else if (primaryDim === "customer_segment") {
        const cust = customers.find(
          (c) =>
            c.id === ord.customer_id || c.email.toLowerCase() === (sAddr.email || "").toLowerCase()
        );
        groupKey =
          cust && cust.orders_count >= 5
            ? "Champions"
            : cust && cust.orders_count >= 2
              ? "Repeat"
              : "New";
      }

      const cur = groups.get(groupKey) || { net_sales: 0, orders_count: 0, refunds: 0 };
      cur.net_sales += netMinor;
      cur.orders_count += 1;
      cur.refunds += refundMinor;
      groups.set(groupKey, cur);
    }

    const rows = Array.from(groups.entries())
      .map(([dimVal, stats]) => ({
        [primaryDim]: dimVal,
        channel: dimVal,
        net_sales: stats.net_sales,
        orders_count: stats.orders_count,
        aov: stats.orders_count > 0 ? Math.round(stats.net_sales / stats.orders_count) : 0,
        refunds: stats.refunds,
      }))
      .sort((a, b) => b.net_sales - a.net_sales)
      .slice(0, parsed.data.limit);

    return NextResponse.json({
      success: true,
      compiledSql: compiled.sql,
      parameters: compiled.params,
      rows,
      rowCount: rows.length,
      metricDictionary: METRIC_DICTIONARY,
    });
  } catch (error: unknown) {
    console.error("Report compilation error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to compile report query" },
      { status: 422 }
    );
  }
}
