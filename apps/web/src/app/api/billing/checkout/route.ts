import { NextResponse } from "next/server";
import { z } from "zod";
import { SUBSCRIPTION_PLANS } from "@storefront-ops/core";
import { requireApiSession } from "@/lib/auth/session-server";

const checkoutSchema = z.object({
  planId: z.enum(["starter", "growth", "scale"]),
  cadence: z.enum(["monthly", "annual"]).default("monthly"),
});

export async function POST(request: Request) {
  const auth = await requireApiSession("settings", "edit");
  if ("errorResponse" in auth) return auth.errorResponse;
  const session = auth.session;

  try {
    const body = await request.json();
    const parsed = checkoutSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid plan selection", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { planId, cadence } = parsed.data;
    const planInfo = SUBSCRIPTION_PLANS[planId];
    const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const hasLiveStripeKey = Boolean(stripeSecretKey && !stripeSecretKey.includes("123456789"));

    if (hasLiveStripeKey && stripeSecretKey) {
      // Live Stripe Checkout Session Creation
      const unitAmount =
        cadence === "annual" ? planInfo.annualPriceCents : planInfo.monthlyPriceCents;
      const interval = cadence === "annual" ? "year" : "month";

      const params = new URLSearchParams();
      params.append("mode", "subscription");
      params.append("customer_email", session.email);
      params.append("client_reference_id", session.organizationId);
      params.append(
        "success_url",
        `${appUrl}/${session.organizationSlug}/settings/billing?session_id={CHECKOUT_SESSION_ID}&success=true&upgraded=${planId}`
      );
      params.append(
        "cancel_url",
        `${appUrl}/${session.organizationSlug}/settings/billing?cancelled=true`
      );
      params.append("line_items[0][price_data][currency]", "usd");
      params.append(
        "line_items[0][price_data][product_data][name]",
        `Storefront Ops - ${planInfo.name} Plan`
      );
      params.append("line_items[0][price_data][recurring][interval]", interval);
      params.append("line_items[0][price_data][unit_amount]", unitAmount.toString());
      params.append("line_items[0][quantity]", "1");
      params.append("metadata[organization_id]", session.organizationId);
      params.append("metadata[organization_slug]", session.organizationSlug);
      params.append("metadata[plan_id]", planId);
      params.append("metadata[cadence]", cadence);
      params.append("subscription_data[metadata][organization_id]", session.organizationId);
      params.append("subscription_data[metadata][organization_slug]", session.organizationSlug);
      params.append("subscription_data[metadata][plan_id]", planId);
      params.append("subscription_data[metadata][cadence]", cadence);

      const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${stripeSecretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
      });

      const stripeData = await stripeRes.json();
      if (!stripeRes.ok) {
        throw new Error(stripeData?.error?.message || "Failed to create Stripe checkout session");
      }

      return NextResponse.json({
        success: true,
        checkoutUrl: stripeData.url,
        sessionId: stripeData.id,
      });
    }

    if (process.env.NODE_ENV === "production") {
      return NextResponse.json({
        success: true,
        mode: "manual_activation",
        planId,
        cadence,
        message: `Upgrade request recorded for ${planInfo.name} (${cadence} - \$${((cadence === "annual" ? planInfo.annualPriceCents : planInfo.monthlyPriceCents) / 100).toFixed(2)}). Complete direct invoice/UPI payment and ask your platform operator to activate ${planInfo.name} for "${session.organizationSlug}" in /admin/tenants.`,
      });
    }

    // Dev/Test simulation fallback
    return NextResponse.json({
      success: true,
      simulated: true,
      message: `Simulated checkout for ${planInfo.name} (${cadence}). In production with live STRIPE_SECRET_KEY, this redirects to Stripe Checkout.`,
      checkoutUrl: `/${session.organizationSlug}/settings/billing?upgraded=${planId}&simulated=true`,
    });
  } catch (error: unknown) {
    console.error("Checkout error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Checkout failed" },
      { status: 500 }
    );
  }
}
