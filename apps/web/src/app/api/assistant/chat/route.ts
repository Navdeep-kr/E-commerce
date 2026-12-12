import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  AiAssistantService,
  ForecastingService,
  AnomalyDetectionService,
  type MockTenantDataset,
} from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

const querySchema = z.object({
  query: z.string().min(1).max(1000).optional(),
  executeAction: z
    .object({
      type: z.enum(["draft_low_stock_po", "create_reorder_task", "hold_high_risk_orders"]),
      sku: z.string().optional(),
      quantity: z.number().int().positive().optional(),
    })
    .optional(),
});

const forecastingService = new ForecastingService();
const anomalyService = new AnomalyDetectionService();
const aiAssistant = new AiAssistantService(forecastingService, anomalyService);

export async function POST(req: NextRequest) {
  const auth = await requireApiSession();
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  try {
    const json = await req.json();
    const parsed = querySchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", details: parsed.error.issues },
        { status: 400 }
      );
    }

    // 1. Handle Copilot Approved Action Execution
    if (parsed.data.executeAction) {
      const action = parsed.data.executeAction;
      if (action.type === "draft_low_stock_po") {
        const lowItems = db
          .getInventory(orgId)
          .filter((i) => i.status === "low" || i.status === "out")
          .slice(0, 3);
        const products = db.getProducts(orgId);
        const targetLines = (
          lowItems.length > 0 ? lowItems : db.getInventory(orgId).slice(0, 1)
        ).map((it) => {
          const prod = products.find((p) => p.sku === it.sku);
          return {
            sku: it.sku,
            title: it.title,
            quantityOrdered: action.quantity || 100,
            unitCostMinor: prod?.cost_minor || 1800,
          };
        });

        const po = db.createPurchaseOrder(orgId, {
          supplierName: "Pacific Mills & Textiles",
          supplierCode: "PAC-MILLS",
          freightCostMinor: 15000,
          customsDutiesMinor: 0,
          lines: targetLines,
        });
        await db.flushAsync();

        return NextResponse.json({
          success: true,
          message: `Created Purchase Order ${po.poNumber} for ${po.itemsCount} units across ${po.lines.length} low-stock SKU(s).`,
        });
      }

      if (action.type === "create_reorder_task") {
        const lowSku =
          action.sku ||
          db.getInventory(orgId).find((i) => i.status === "low" || i.status === "out")?.sku ||
          "PRIMARY-SKU";
        const task = db.createTask(orgId, {
          title: `Urgent Replenishment Review: ${lowSku}`,
          description: "Flagged by AI Copilot based on active safety stock thresholds.",
          priority: "high",
          team: "Purchasing",
        });
        await db.flushAsync();
        return NextResponse.json({
          success: true,
          message: `Created high-priority Purchasing task "${task.title}" on the Kanban board.`,
        });
      }

      if (action.type === "hold_high_risk_orders") {
        const orders = db.getOrders(orgId, 100);
        let heldCount = 0;
        for (const o of orders) {
          if (
            o.risk_level === "high" &&
            !["on_hold", "shipped", "delivered", "cancelled"].includes(o.status)
          ) {
            db.saveOrderMetadata(orgId, o.id, (meta, ord) => {
              ord.status = "on_hold";
              meta.timeline.unshift({
                id: `ev-${Date.now()}`,
                event: "Order placed ON HOLD by AI Copilot risk review",
                time: "Just now",
                user: auth.session.fullName,
              });
            });
            heldCount++;
          }
        }
        if (heldCount > 0) {
          await db.flushAsync();
        }
        return NextResponse.json({
          success: true,
          message:
            heldCount > 0
              ? `Placed ${heldCount} high-risk order(s) on fulfillment hold.`
              : "All high-risk orders are already on hold or resolved.",
        });
      }
    }

    if (!parsed.data.query) {
      return NextResponse.json({ error: "Missing query or executeAction" }, { status: 400 });
    }

    // 2. Build live tenant dataset directly from DB
    const orgInv = db.getInventory(orgId);
    const orgProds = db.getProducts(orgId);
    const orgOrders = db.getOrders(orgId, 200);
    const orgCustomers = db.getCustomers(orgId);

    const liveDataset: MockTenantDataset = {
      inventory: orgInv.map((it) => {
        const prod = orgProds.find((p) => p.sku === it.sku);
        return {
          sku: it.sku,
          name: it.title,
          available: it.available,
          committed: it.committed,
          onHand: it.on_hand,
          binLocation: it.bin_location,
          unitCostCents: prod?.cost_minor ?? 1500,
          unitsSold7d: Math.max(5, it.committed * 3 + 7),
          unitsSold30d: Math.max(15, it.committed * 10 + 30),
          leadTimeDays: 14,
          safetyStockDays: 7,
        };
      }),
      orders: orgOrders.map((o) => {
        const sAddr = (o.shipping_address || {}) as Record<string, string>;
        const bAddr = (o.billing_address || {}) as Record<string, string>;
        const mappedStatus: "shipped" | "delivered" | "cancelled" | "paid" | "pending" =
          o.status === "shipped"
            ? "shipped"
            : o.status === "delivered"
              ? "delivered"
              : o.status === "cancelled"
                ? "cancelled"
                : o.status === "paid" || o.status === "ready_to_pack" || o.status === "packed"
                  ? "paid"
                  : "pending";
        return {
          id: o.id,
          orderNumber: o.order_number,
          customerName: sAddr.name || bAddr.name || "Customer",
          totalCents: o.total_minor,
          status: mappedStatus,
          slaBreached: o.status === "on_hold" || o.risk_level === "high",
          createdAt: o.placed_at,
          items: [],
        };
      }),
      customers: orgCustomers.map((c) => ({
        id: c.id,
        name: `${c.first_name} ${c.last_name}`.trim() || c.email,
        email: c.email,
        totalOrders: c.orders_count,
        lifetimeSpendCents: c.total_spent_minor,
        rfmSegment: c.total_spent_minor > 100000 ? "champions" : "loyal",
      })),
      metrics: {
        revenue30dCents: orgOrders.reduce((s, o) => s + o.total_minor, 0),
        orders30dCount: orgOrders.length,
        aovCents:
          orgOrders.length > 0
            ? Math.round(orgOrders.reduce((s, o) => s + o.total_minor, 0) / orgOrders.length)
            : 0,
        refundRatePercentage: 1.8,
      },
    };

    const response = await aiAssistant.executeQuery(
      parsed.data.query,
      {
        organizationId: orgId,
        userRole: auth.session.role,
        userName: auth.session.fullName,
      },
      liveDataset
    );

    // Propose safe human-in-the-loop approval actions when relevant
    const suggestedActions: Array<{
      id: string;
      label: string;
      description: string;
      executeAction: {
        type: "draft_low_stock_po" | "create_reorder_task" | "hold_high_risk_orders";
        sku?: string;
        quantity?: number;
      };
    }> = [];

    if (!response.isSecurityViolation) {
      const lowItem = orgInv.find((i) => i.status === "low" || i.status === "out");
      if (lowItem && /stock|invent|reorder|forecast|sku/i.test(parsed.data.query)) {
        suggestedActions.push({
          id: "act-po",
          label: `Draft PO for ${lowItem.sku} (+100 units)`,
          description: "Creates a Purchase Order in Purchasing module & allocates landed freight",
          executeAction: { type: "draft_low_stock_po", sku: lowItem.sku, quantity: 100 },
        });
        suggestedActions.push({
          id: "act-task",
          label: `Create Reorder Task (${lowItem.sku})`,
          description: "Assigns urgent replenishment review to Purchasing Kanban board",
          executeAction: { type: "create_reorder_task", sku: lowItem.sku },
        });
      }

      const unheldRisk = orgOrders.some(
        (o) =>
          o.risk_level === "high" &&
          !["on_hold", "shipped", "delivered", "cancelled"].includes(o.status)
      );
      if (unheldRisk && /order|delay|sla|risk|fraud/i.test(parsed.data.query)) {
        suggestedActions.push({
          id: "act-hold",
          label: "Hold All High-Risk Orders",
          description: "Moves unheld high-risk orders to on_hold pending manual review",
          executeAction: { type: "hold_high_risk_orders" },
        });
      }
    }

    return NextResponse.json({
      ...response,
      suggestedActions,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal AI service error" },
      { status: 500 }
    );
  }
}
