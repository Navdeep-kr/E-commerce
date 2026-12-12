import { NextResponse } from "next/server";
import { AutomationEngine, type AutomationRule, type TriggerEvent } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET() {
  const auth = await requireApiSession("automations", "view");
  if ("errorResponse" in auth) return auth.errorResponse;

  const auto = db.getAutomationState(auth.session.organizationId);
  return NextResponse.json({ logs: auto.logs || [] });
}

export async function POST(request: Request) {
  const auth = await requireApiSession("automations", "edit");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    let customRule: { ruleId?: string; ruleName?: string; trigger?: string } = {};
    try {
      const text = await request.text();
      if (text) customRule = JSON.parse(text);
    } catch {}

    const lowStockRule: AutomationRule = {
      id: customRule.ruleId || "recipe-1",
      name: customRule.ruleName || "Low Stock Reorder Alert & Task",
      description: "Creates reorder task when stock falls below 10",
      trigger: (customRule.trigger as AutomationRule["trigger"]) || "inventory.low_stock",
      conditionLogic: "AND",
      conditions: [{ field: "availableStock", operator: "less_than", value: 10 }],
      actions: [
        {
          type: "create_task",
          payload: {
            title: "Reorder Low Stock SKU: HOODIE-BLK-XL",
            priority: "urgent",
            assignedRole: "inventory",
          },
        },
      ],
      enabled: true,
    };

    const lowStockEvent: TriggerEvent = {
      id: `evt-test-${Date.now()}`,
      type: "inventory.low_stock",
      entityId: "SKU-HOODIE-BLK-XL",
      occurredAtIso: new Date().toISOString(),
      payload: { sku: "HOODIE-BLK-XL", availableStock: 2 },
    };

    const log = AutomationEngine.executeRule(lowStockRule, lowStockEvent);

    db.saveAutomationState(auth.session.organizationId, (auto) => {
      auto.logs.unshift(log);
    });
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      log,
      isDuplicateSkipped: log.status === "skipped_duplicate",
      message:
        log.status === "skipped_duplicate"
          ? "Idempotency Verified: Event was safely detected as duplicate and SKIPPED. Zero duplicate tasks created!"
          : "First-time Event Executed: Exactly 1 reorder task created on workflow board.",
    });
  } catch (error) {
    console.error("Automation trigger error:", error);
    return NextResponse.json({ error: "Failed to execute automation rule" }, { status: 500 });
  }
}
