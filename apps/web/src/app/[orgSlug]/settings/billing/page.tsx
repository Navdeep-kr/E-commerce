"use client";

import {
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Package,
  Receipt,
  ShoppingCart,
  Users,
} from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

export default function BillingPage() {
  const routeParams = useParams();
  const orgSlug = (routeParams?.orgSlug as string) || "acme-commerce";

  const [currentPlanId, setCurrentPlanId] = useState<"starter" | "growth" | "scale">("growth");
  const [subscriptionStatus, setSubscriptionStatus] = useState<string>("active");
  const [periodEndIso, setPeriodEndIso] = useState<string>("");
  const [usageStats, setUsageStats] = useState({
    monthlyOrdersUsed: 0,
    activeSkusCount: 0,
    teamSeatsUsed: 1,
  });
  const [billingCadence, setBillingCadence] = useState<"monthly" | "annual">("monthly");
  const [stripeCustomerId, setStripeCustomerId] = useState<string>("");
  const [stripeSubscriptionId, setStripeSubscriptionId] = useState<string>("");
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("success") === "true") {
        const plan = params.get("upgraded")?.toUpperCase();
        setSuccessMessage(
          plan
            ? `Stripe checkout completed for ${plan}. Subscription status updates automatically via webhook.`
            : "Stripe checkout completed! Subscription status updates automatically via webhook."
        );
      } else if (params.get("cancelled") === "true") {
        setErrorMessage("Stripe checkout was cancelled. No charge was made.");
      }
    }

    fetch("/api/billing/subscription")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.subscription?.planId) setCurrentPlanId(data.subscription.planId);
        if (data?.subscription?.status) setSubscriptionStatus(data.subscription.status);
        if (data?.subscription?.currentPeriodEnd)
          setPeriodEndIso(data.subscription.currentPeriodEnd);
        if (data?.subscription?.stripeCustomerId)
          setStripeCustomerId(data.subscription.stripeCustomerId);
        if (data?.subscription?.stripeSubscriptionId)
          setStripeSubscriptionId(data.subscription.stripeSubscriptionId);
        if (data?.usage) {
          setUsageStats({
            monthlyOrdersUsed: Number(data.usage.monthlyOrdersUsed || 0),
            activeSkusCount: Number(data.usage.activeSkusCount || 0),
            teamSeatsUsed: Number(data.usage.teamSeatsUsed || 1),
          });
        }
      })
      .catch(() => {});
  }, [orgSlug]);

  const downloadInvoiceReceipt = (
    invoiceNo: string,
    dateStr: string,
    amountStr: string,
    desc: string
  ) => {
    const content = [
      "STOREFRONT OPS - BILLING RECEIPT",
      `Organization: ${orgSlug}`,
      `Invoice #: ${invoiceNo}`,
      `Date: ${dateStr}`,
      `Description: ${desc}`,
      `Amount Paid: ${amountStr}`,
      `Status: PAID`,
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${invoiceNo}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const plans = [
    {
      id: "starter" as const,
      name: "Starter",
      description: "Essential operations for growing direct-to-consumer brands.",
      monthlyPrice: 49,
      annualPrice: 490,
      limits: {
        orders: "500 orders/mo",
        skus: "100 SKUs",
        seats: "2 team seats",
        apiKeys: false,
        customReports: false,
      },
    },
    {
      id: "growth" as const,
      name: "Growth",
      description:
        "High-velocity operations with automated wave picking and carrier rate shopping.",
      monthlyPrice: 149,
      annualPrice: 1490,
      limits: {
        orders: "2,500 orders/mo",
        skus: "1,000 SKUs",
        seats: "5 team seats",
        apiKeys: true,
        customReports: true,
      },
      popular: true,
    },
    {
      id: "scale" as const,
      name: "Scale",
      description:
        "Enterprise omnichannel operations with unlimited throughput and dedicated support.",
      monthlyPrice: 399,
      annualPrice: 3990,
      limits: {
        orders: "Unlimited orders",
        skus: "Unlimited SKUs",
        seats: "20 team seats",
        apiKeys: true,
        customReports: true,
      },
    },
  ];

  const handleUpgrade = async (planId: "starter" | "growth" | "scale") => {
    setIsUpgrading(true);
    setSuccessMessage(null);
    setErrorMessage(null);
    try {
      const checkoutRes = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, cadence: billingCadence }),
      });
      const checkoutData = await checkoutRes.json();

      if (!checkoutRes.ok) {
        setErrorMessage(checkoutData.error || "Unable to initiate subscription checkout.");
        return;
      }

      if (
        typeof checkoutData.checkoutUrl === "string" &&
        checkoutData.checkoutUrl.startsWith("http")
      ) {
        window.location.href = checkoutData.checkoutUrl;
        return;
      }

      if (checkoutData.mode === "manual_activation") {
        setSuccessMessage(
          checkoutData.message ||
            `Upgrade request recorded for ${planId.toUpperCase()}. Contact the platform operator to activate your plan.`
        );
        return;
      }

      if (checkoutData.simulated) {
        const upgradeRes = await fetch("/api/billing/upgrade", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planId, cadence: billingCadence }),
        });
        const upgradeData = await upgradeRes.json();
        if (upgradeRes.ok && upgradeData.success) {
          setCurrentPlanId(planId);
          setSubscriptionStatus("active");
          setSuccessMessage(
            `Sandbox checkout completed: plan updated to ${upgradeData.plan.name}.`
          );
        } else {
          setErrorMessage(upgradeData.error || "Unable to activate sandbox upgrade.");
        }
      }
    } catch {
      setErrorMessage("Network error while connecting to Stripe Checkout.");
    } finally {
      setIsUpgrading(false);
    }
  };

  return (
    <div className="w-full space-y-8 bg-white min-h-screen text-black">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between border-b border-zinc-200 pb-4 gap-4">
        <div>
          <div className="flex items-center gap-2">
            <CreditCard className="h-6 w-6 text-black" />
            <h1 className="text-2xl font-bold tracking-tight text-black">
              Subscription & Usage Metering
            </h1>
          </div>
          <p className="text-sm text-zinc-600 mt-1">
            Manage your store plan, monitor real-time monthly usage quotas, and view invoice
            history.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-white text-green-700 border border-green-300 flex items-center gap-1.5 shadow-xs capitalize">
            <CheckCircle2 className="h-3.5 w-3.5 text-green-600" /> Subscription{" "}
            {subscriptionStatus}
          </span>
        </div>
      </div>

      {successMessage && (
        <div className="p-4 bg-white border-2 border-green-500 text-green-700 rounded-xl text-sm flex items-center justify-between shadow-md">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-green-600" />
            <span className="font-semibold text-black">{successMessage}</span>
          </div>
          <button
            onClick={() => setSuccessMessage(null)}
            className="text-xs text-black font-bold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 bg-white border-2 border-red-400 text-red-700 rounded-xl text-sm flex items-center justify-between shadow-md">
          <span className="font-semibold text-red-700">{errorMessage}</span>
          <button
            onClick={() => setErrorMessage(null)}
            className="text-xs text-black font-bold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Usage Metering Row */}
      {(() => {
        const orderLimit =
          currentPlanId === "scale" ? Infinity : currentPlanId === "growth" ? 2500 : 500;
        const skuLimit =
          currentPlanId === "scale" ? Infinity : currentPlanId === "growth" ? 1000 : 100;
        const seatLimit = currentPlanId === "scale" ? 20 : currentPlanId === "growth" ? 5 : 2;
        const orderPct =
          orderLimit === Infinity
            ? 15
            : Math.min(100, Math.round((usageStats.monthlyOrdersUsed / orderLimit) * 100));
        const skuPct =
          skuLimit === Infinity
            ? 15
            : Math.min(100, Math.round((usageStats.activeSkusCount / skuLimit) * 100));
        const seatPct = Math.min(100, Math.round((usageStats.teamSeatsUsed / seatLimit) * 100));
        const resetLabel = periodEndIso
          ? `Resets ${new Date(periodEndIso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`
          : "Active billing cycle";

        return (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Meter 1: Orders */}
            <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-zinc-600 flex items-center gap-1.5 font-semibold">
                  <ShoppingCart className="h-4 w-4 text-black" /> Monthly Orders
                </span>
                <span className="font-bold text-black">
                  {usageStats.monthlyOrdersUsed.toLocaleString()} /{" "}
                  {orderLimit === Infinity ? "∞" : orderLimit.toLocaleString()}
                </span>
              </div>
              <div className="w-full bg-zinc-100 h-2.5 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${orderPct >= 90 ? "bg-red-600" : "bg-black"}`}
                  style={{ width: `${orderPct}%` }}
                />
              </div>
              <div className="flex justify-between text-xs text-zinc-500 font-medium">
                <span>{orderLimit === Infinity ? "Unlimited tier" : `${orderPct}% consumed`}</span>
                <span>{resetLabel}</span>
              </div>
            </div>

            {/* Meter 2: Active SKUs */}
            <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-zinc-600 flex items-center gap-1.5 font-semibold">
                  <Package className="h-4 w-4 text-black" /> Catalog SKUs
                </span>
                <span className="font-bold text-black">
                  {usageStats.activeSkusCount.toLocaleString()} /{" "}
                  {skuLimit === Infinity ? "∞" : skuLimit.toLocaleString()}
                </span>
              </div>
              <div className="w-full bg-zinc-100 h-2.5 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${skuPct >= 90 ? "bg-red-600" : "bg-green-600"}`}
                  style={{ width: `${skuPct}%` }}
                />
              </div>
              <div className="flex justify-between text-xs text-zinc-500 font-medium">
                <span>{skuLimit === Infinity ? "Unlimited tier" : `${skuPct}% capacity`}</span>
                <span>All locations tracked</span>
              </div>
            </div>

            {/* Meter 3: Team Seats */}
            <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-zinc-600 flex items-center gap-1.5 font-semibold">
                  <Users className="h-4 w-4 text-black" /> Team Seats
                </span>
                <span className="font-bold text-black">
                  {usageStats.teamSeatsUsed} / {seatLimit}
                </span>
              </div>
              <div className="w-full bg-zinc-100 h-2.5 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${seatPct >= 90 ? "bg-red-600" : "bg-orange-600"}`}
                  style={{ width: `${seatPct}%` }}
                />
              </div>
              <div className="flex justify-between text-xs text-zinc-500 font-medium">
                <span>{Math.max(0, seatLimit - usageStats.teamSeatsUsed)} seat(s) remaining</span>
                <span>Role RBAC active</span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Cadence Toggle */}
      <div className="flex flex-col items-center justify-center space-y-3">
        <div className="inline-flex items-center p-1 bg-white border border-zinc-200 rounded-xl shadow-xs">
          <button
            onClick={() => setBillingCadence("monthly")}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition ${
              billingCadence === "monthly"
                ? "bg-black text-white shadow-sm"
                : "text-zinc-600 hover:text-black"
            }`}
          >
            Monthly Billing
          </button>
          <button
            onClick={() => setBillingCadence("annual")}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
              billingCadence === "annual"
                ? "bg-black text-white shadow-sm"
                : "text-zinc-600 hover:text-black"
            }`}
          >
            Annual Billing{" "}
            <span className="text-[10px] bg-white text-green-700 border border-green-300 px-1.5 py-0.5 rounded font-bold">
              2 Months Free
            </span>
          </button>
        </div>
      </div>

      {/* Plan Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {plans.map((p) => {
          const isCurrent = currentPlanId === p.id;
          const price =
            billingCadence === "monthly" ? p.monthlyPrice : Math.round(p.annualPrice / 12);

          return (
            <div
              key={p.id}
              className={`relative rounded-2xl border p-6 flex flex-col justify-between transition shadow-sm bg-white ${
                isCurrent
                  ? "border-2 border-green-600 ring-2 ring-green-600/20"
                  : "border-zinc-200 hover:border-black"
              }`}
            >
              {p.popular && !isCurrent && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 bg-black text-white rounded-full text-[10px] font-bold uppercase tracking-wider shadow">
                  Most Popular
                </div>
              )}

              {isCurrent && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 bg-green-600 text-white rounded-full text-[10px] font-bold uppercase tracking-wider shadow">
                  Current Plan
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <h3 className="text-xl font-bold text-black">{p.name}</h3>
                  <p className="text-xs text-zinc-600 mt-1 min-h-[32px]">{p.description}</p>
                </div>

                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-black">${price}</span>
                  <span className="text-xs text-zinc-500 font-semibold">/ month</span>
                </div>

                <ul className="space-y-2 text-xs text-zinc-700 pt-3 border-t border-zinc-200">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                    <span>{p.limits.orders}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                    <span>{p.limits.skus}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                    <span>{p.limits.seats}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                    <span>AI Operations Copilot & Forecasting</span>
                  </li>
                  <li className="flex items-center gap-2">
                    {p.limits.apiKeys ? (
                      <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                    ) : (
                      <span className="text-zinc-400 line-through">Public REST API & Webhooks</span>
                    )}
                    {p.limits.apiKeys && <span>Public REST API & Webhooks</span>}
                  </li>
                  <li className="flex items-center gap-2">
                    {p.limits.customReports ? (
                      <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                    ) : (
                      <span className="text-zinc-400 line-through">Custom SQL Report Builder</span>
                    )}
                    {p.limits.customReports && <span>Custom SQL Report Builder</span>}
                  </li>
                </ul>
              </div>

              <div className="pt-6">
                <button
                  onClick={() => handleUpgrade(p.id)}
                  disabled={isCurrent || isUpgrading}
                  className={`w-full py-2.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center justify-center gap-1.5 ${
                    isCurrent
                      ? "bg-zinc-100 text-zinc-400 cursor-not-allowed border border-zinc-200"
                      : "bg-black hover:bg-zinc-800 text-white"
                  }`}
                >
                  {isCurrent ? "Current Plan" : `Upgrade to ${p.name}`}
                  {!isCurrent && <ArrowUpRight className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Billing Account & Receipt Section */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-bold text-black flex items-center gap-2">
            <Receipt className="h-4 w-4 text-black" /> Subscription Billing Record
          </h2>
          <span className="text-xs text-zinc-500 font-mono">
            {stripeCustomerId && !stripeCustomerId.startsWith("cus_mock")
              ? `Stripe Customer: ${stripeCustomerId}`
              : "No live Stripe customer attached yet"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-white border-b border-zinc-200 text-black uppercase font-bold">
              <tr>
                <th className="py-2.5 px-4">Reference</th>
                <th className="py-2.5 px-4">Period End</th>
                <th className="py-2.5 px-4">Plan / Description</th>
                <th className="py-2.5 px-4">Rate</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {(() => {
                const activePlan = plans.find((p) => p.id === currentPlanId) || plans[1];
                const rateDollars =
                  billingCadence === "annual" ? activePlan.annualPrice : activePlan.monthlyPrice;
                const refId =
                  stripeSubscriptionId && !stripeSubscriptionId.startsWith("sub_mock")
                    ? stripeSubscriptionId
                    : `SUB-${orgSlug.toUpperCase()}`;
                const endLabel = periodEndIso
                  ? new Date(periodEndIso).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "Current Cycle";
                return (
                  <tr className="hover:bg-zinc-50">
                    <td className="py-3 px-4 font-mono font-bold text-black">{refId}</td>
                    <td className="py-3 px-4 text-zinc-600">{endLabel}</td>
                    <td className="py-3 px-4 text-black">
                      {activePlan.name} ({billingCadence === "annual" ? "Annual" : "Monthly"})
                    </td>
                    <td className="py-3 px-4 font-bold text-black">${rateDollars.toFixed(2)}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white text-green-700 border border-green-300">
                        {subscriptionStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          downloadInvoiceReceipt(
                            refId,
                            endLabel,
                            `$${rateDollars.toFixed(2)}`,
                            `${activePlan.name} (${billingCadence})`
                          )
                        }
                        className="text-black font-bold hover:underline"
                      >
                        Download
                      </button>
                    </td>
                  </tr>
                );
              })()}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
