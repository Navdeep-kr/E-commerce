import { NextResponse } from "next/server";
import { z } from "zod";
import { AutomationEngine, type AutomationRule } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET() {
  const auth = await requireApiSession("automations", "view");
  if ("errorResponse" in auth) return auth.errorResponse;

  const recipes = AutomationEngine.getPrebuiltRecipes();
  const autoState = db.getAutomationState(auth.session.organizationId);
  const activeRules: AutomationRule[] = [
    ...recipes.filter((r) => autoState.installedRuleIds.includes(r.id)),
    ...(autoState.customRules || []),
  ];

  return NextResponse.json({
    activeRules,
    recipes,
    totalRecipesCount: recipes.length,
  });
}

const installRecipeSchema = z.object({
  recipeId: z.string(),
});

export async function POST(request: Request) {
  const auth = await requireApiSession("automations", "create");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = installRecipeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid recipe installation payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const recipes = AutomationEngine.getPrebuiltRecipes();
    const target = recipes.find((r) => r.id === parsed.data.recipeId);
    if (!target) {
      return NextResponse.json({ error: "Recipe not found" }, { status: 404 });
    }

    db.saveAutomationState(auth.session.organizationId, (auto) => {
      if (!auto.installedRuleIds.includes(target.id)) {
        auto.installedRuleIds.push(target.id);
      }
      auto.logs.unshift({
        id: `log-${Date.now()}`,
        ruleId: target.id,
        ruleName: target.name,
        eventId: `evt-install-${Date.now()}`,
        deduplicationKey: `${target.id}:installed`,
        status: "success",
        message: `Installed and activated automation rule "${target.name}".`,
        executedActionsCount: 1,
        timestampIso: new Date().toISOString(),
      });
    });
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      rule: target,
      message: `Recipe "${target.name}" installed and activated successfully.`,
    });
  } catch (error) {
    console.error("Install recipe error:", error);
    return NextResponse.json({ error: "Failed to install recipe" }, { status: 500 });
  }
}
