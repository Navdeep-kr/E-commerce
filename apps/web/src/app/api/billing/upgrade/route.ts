import { requireApiSession } from "@/lib/auth/session-server";
import {
  SUBSCRIPTION_PLANS,
  type SubscriptionPlanId,
  type TenantSubscription,
} from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const upgradeSchema = z.object({
  planId: z.enum(["starter", "growth", "scale"]),
  cadence: z.enum(["monthly", "annual"]).default("monthly"),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await requireApiSession("settings", "edit");
    if ("errorResponse" in auth) return auth.errorResponse;

    if (
      process.env.NODE_ENV === "production" &&
      process.env.ALLOW_UNVERIFIED_PLAN_UPGRADES !== "true"
    ) {
      return NextResponse.json(
        {
          error:
            "Direct unverified plan upgrades are disabled in production. Complete checkout via Stripe Billing.",
        },
        { status: 402 }
      );
    }

    const orgId = auth.session.organizationId;

    const json = await req.json();
    const parsed = upgradeSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid plan upgrade request", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { planId } = parsed.data;
    const targetPlan = SUBSCRIPTION_PLANS[planId as SubscriptionPlanId];

    const currentPeriodStart = new Date().toISOString();
    const currentPeriodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    const rawUpdated = db.updateSubscription(orgId, {
      planId: planId as SubscriptionPlanId,
      status: "active",
      currentPeriodStart,
      currentPeriodEnd,
      trialEnd: null,
      cancelAtPeriodEnd: false,
      gracePeriodEnd: null,
      isReadOnly: false,
    });
    await db.flushAsync();

    const updatedSub: TenantSubscription = {
      organizationId: rawUpdated.organizationId,
      planId: rawUpdated.planId,
      status: rawUpdated.status,
      currentPeriodStart: rawUpdated.currentPeriodStart,
      currentPeriodEnd: rawUpdated.currentPeriodEnd,
      trialEnd: rawUpdated.trialEnd,
      cancelAtPeriodEnd: rawUpdated.cancelAtPeriodEnd,
      gracePeriodEnd: rawUpdated.gracePeriodEnd,
      stripeCustomerId: rawUpdated.stripeCustomerId,
      stripeSubscriptionId: rawUpdated.stripeSubscriptionId,
      isReadOnly: rawUpdated.isReadOnly,
    };

    return NextResponse.json({
      success: true,
      message: `Successfully upgraded to ${targetPlan.name} plan.`,
      subscription: updatedSub,
      plan: targetPlan,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process subscription upgrade" },
      { status: 500 }
    );
  }
}
