import { db } from "@storefront-ops/db";
import { StripeAdapter, WebhookPipeline } from "@storefront-ops/integrations";
import { NextResponse } from "next/server";

const pipeline = new WebhookPipeline();
const stripe = new StripeAdapter();

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const sigHeader = request.headers.get("stripe-signature") || "";

    // Verify Stripe webhook signature (strictly required in production or when header is provided)
    if (process.env.NODE_ENV === "production" || sigHeader) {
      if (!sigHeader) {
        return NextResponse.json(
          { error: "Missing mandatory stripe-signature header" },
          { status: 401 }
        );
      }
      const isValid = stripe.verifyWebhookSignature(rawBody, sigHeader);
      if (!isValid) {
        return NextResponse.json({ error: "Invalid Stripe signature" }, { status: 401 });
      }
    }

    const event = JSON.parse(rawBody);
    await db.hydrateFromPostgresAsync();
    const eventType = event.type || "payment.succeeded";
    const obj = event.data?.object || event;

    let updatedOrgId: string | null = null;
    const resolveOrgId = (): string | null =>
      obj.client_reference_id ||
      obj.metadata?.organization_id ||
      (process.env.NODE_ENV !== "production"
        ? db.getOrganizationBySlug("acme-commerce")?.id || null
        : null);

    const resolvePlanId = (): "starter" | "growth" | "scale" | undefined => {
      const candidate = obj.metadata?.plan_id;
      return candidate === "starter" || candidate === "growth" || candidate === "scale"
        ? candidate
        : undefined;
    };

    // Handle Stripe Subscription Lifecycle Events
    if (eventType === "checkout.session.completed") {
      const orgId = resolveOrgId();
      if (orgId) {
        const planId = resolvePlanId();
        const durationDays = obj.metadata?.cadence === "annual" ? 365 : 30;
        const periodStart = new Date().toISOString();
        const periodEnd = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();
        db.updateSubscription(orgId, {
          ...(planId ? { planId } : {}),
          status: "active",
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
          trialEnd: null,
          gracePeriodEnd: null,
          stripeCustomerId: obj.customer || `cus_${orgId.slice(0, 8)}`,
          stripeSubscriptionId: obj.subscription || `sub_${Date.now()}`,
          isReadOnly: false,
        });
        updatedOrgId = orgId;
      }
    } else if (eventType === "invoice.payment_succeeded") {
      const orgId = resolveOrgId();
      if (orgId) {
        const planId = resolvePlanId();
        const periodStart = new Date().toISOString();
        const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        db.updateSubscription(orgId, {
          ...(planId ? { planId } : {}),
          status: "active",
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
          gracePeriodEnd: null,
          isReadOnly: false,
        });
        updatedOrgId = orgId;
      }
    } else if (eventType === "customer.subscription.updated") {
      const orgId = resolveOrgId();
      const stripeStatus = obj.status;
      if (
        orgId &&
        ["active", "past_due", "canceled", "unpaid", "trialing"].includes(stripeStatus)
      ) {
        const planId = resolvePlanId();
        db.updateSubscription(orgId, {
          ...(planId ? { planId } : {}),
          status: stripeStatus,
          ...(stripeStatus === "active" ? { gracePeriodEnd: null } : {}),
          isReadOnly: ["canceled", "unpaid"].includes(stripeStatus),
        });
        updatedOrgId = orgId;
      }
    } else if (eventType === "customer.subscription.deleted") {
      const orgId = resolveOrgId();
      if (orgId) {
        db.updateSubscription(orgId, {
          status: "canceled",
          isReadOnly: true,
        });
        updatedOrgId = orgId;
      }
    } else if (eventType === "invoice.payment_failed") {
      const orgId = resolveOrgId();
      if (orgId) {
        db.getSubscription(orgId);
        const graceEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        db.updateSubscription(orgId, {
          status: "past_due",
          gracePeriodEnd: graceEnd,
          isReadOnly: false,
        });
        updatedOrgId = orgId;
      }
    }

    const result = pipeline.ingestWebhook(
      {
        integrationId: "stripe_gateway",
        eventId: event.id || `evt_${Date.now()}`,
        eventType: eventType.includes("refund") ? "payment.refunded" : "payment.succeeded",
        payload: obj,
        receivedAtIso: new Date().toISOString(),
      },
      (_p) => ({})
    );

    await db.flushAsync();

    return NextResponse.json({
      success: true,
      eventId: event.id,
      eventType,
      ingestionStatus: result.status,
      message: result.message,
      updatedOrgId,
    });
  } catch (error: unknown) {
    console.error("Stripe webhook error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Webhook processing failed" },
      { status: 500 }
    );
  }
}
