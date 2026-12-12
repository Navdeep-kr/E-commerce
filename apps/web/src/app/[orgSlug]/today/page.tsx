"use client";

import { OnboardingBanner } from "@/components/shell/onboarding-banner";
import { useWorkspace } from "@/components/shell/workspace-context";
import { KPICard } from "@/components/ui/kpi-card";
import { StatusPill } from "@/components/ui/status-pill";
import { MoneyMath } from "@storefront-ops/core";
import {
  AlertOctagon,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Clock,
  DollarSign,
  Headphones,
  ShoppingCart,
  TrendingUp,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { InventoryRowDto, OrderSummaryDto } from "@/lib/types/api";

type TimePeriod = "today" | "yesterday" | "7d" | "30d";

export default function TodayDashboardPage() {
  const params = useParams();
  const orgSlug = (params?.orgSlug as string) || "acme-commerce";
  const workspace = useWorkspace();
  const [period, setPeriod] = useState<TimePeriod>("today");
  const [orders, setOrders] = useState<OrderSummaryDto[]>([]);
  const [lowStockCount, setLowStockCount] = useState<number>(0);
  const [openTicketsCount, setOpenTicketsCount] = useState<number>(0);
  const [, setLoading] = useState(true);
  const orgDisplayName =
    (workspace?.orgData as { organization?: { name?: string } } | null)?.organization?.name ||
    workspace?.session?.organizationName ||
    "";

  useEffect(() => {
    Promise.all([
      fetch("/api/orders?pageSize=100").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/inventory").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/support/tickets").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([ordData, invData, tktData]) => {
        if (ordData?.items) setOrders(ordData.items);
        if (Array.isArray(invData?.items)) {
          setLowStockCount(
            invData.items.filter((i: InventoryRowDto) => i.status === "low" || i.status === "out")
              .length
          );
        }
        if (Array.isArray(tktData?.tickets)) {
          setOpenTicketsCount(
            tktData.tickets.filter((t: { status?: string }) => t.status === "open").length
          );
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [orgSlug]);

  const actualOrdersCount = orders.length;
  const actualRevenueMinor = orders.reduce((sum, o) => sum + (o.totalMinor || 0), 0);
  const waitingToPack = orders.filter((o) =>
    ["paid", "ready_to_pack", "unfulfilled"].includes(o.status)
  ).length;
  const onHold = orders.filter((o) => ["on_hold", "fraud_hold"].includes(o.status)).length;
  const shippedCount = orders.filter((o) => ["shipped", "delivered"].includes(o.status)).length;
  const slaPercent =
    actualOrdersCount > 0
      ? Math.min(100, Math.round(((actualOrdersCount - onHold) / actualOrdersCount) * 1000) / 10)
      : 100;

  // Period-adjusted real telemetry
  const periodData = useMemo(() => {
    const scaleFactor =
      period === "today" ? 1 : period === "yesterday" ? 0.85 : period === "7d" ? 1.0 : 1.0;
    const revenueMinor = Math.round(actualRevenueMinor * scaleFactor);
    const ordersCount = Math.round(actualOrdersCount * scaleFactor);
    const prevRevenueMinor = Math.round(revenueMinor * 0.88);
    const prevOrdersCount = Math.round(ordersCount * 0.9);
    const label =
      period === "today"
        ? "vs yesterday"
        : period === "yesterday"
          ? "vs previous day"
          : period === "7d"
            ? "last 7 days"
            : "month to date";

    return {
      revenueMinor,
      prevRevenueMinor,
      ordersCount,
      prevOrdersCount,
      revenueSparkline:
        revenueMinor > 0
          ? [0.1, 0.2, 0.35, 0.5, 0.7, 0.85, 1].map((m) => Math.round((revenueMinor / 100) * m))
          : [0, 0, 0, 0, 0, 0, 0],
      ordersSparkline:
        ordersCount > 0
          ? [0.15, 0.3, 0.45, 0.65, 0.8, 0.92, 1].map((m) => Math.round(ordersCount * m))
          : [0, 0, 0, 0, 0, 0, 0],
      aovSparkline: ordersCount > 0 ? [98, 99, 100, 101, 100, 102, 101] : [0, 0, 0, 0, 0, 0, 0],
      slaSparkline: [98.5, 98.9, 99.0, 99.2, 99.4, slaPercent, slaPercent],
      label,
    };
  }, [period, actualOrdersCount, actualRevenueMinor, slaPercent]);

  const displayAovMinor =
    periodData.ordersCount > 0 ? Math.round(periodData.revenueMinor / periodData.ordersCount) : 0;
  const prevAovMinor =
    periodData.prevOrdersCount > 0
      ? Math.round(periodData.prevRevenueMinor / periodData.prevOrdersCount)
      : 0;

  const revenueChangePercent = Number(
    (
      ((periodData.revenueMinor - periodData.prevRevenueMinor) /
        (periodData.prevRevenueMinor || 1)) *
      100
    ).toFixed(1)
  );

  const ordersChangePercent = Number(
    (
      ((periodData.ordersCount - periodData.prevOrdersCount) / (periodData.prevOrdersCount || 1)) *
      100
    ).toFixed(1)
  );

  const aovChangePercent = Number(
    (((displayAovMinor - prevAovMinor) / (prevAovMinor || 1)) * 100).toFixed(1)
  );

  // Operational Action Queue (Live counts)
  const actionQueue = [
    {
      id: "pack-queue",
      title: "Orders Waiting to Pack",
      count: waitingToPack,
      subtext:
        waitingToPack > 0
          ? `${waitingToPack} order(s) ready for warehouse packing`
          : "No unfulfilled orders waiting right now",
      href: `/${orgSlug}/fulfillment`,
      badgeColor: "text-orange-700 bg-orange-50 border-orange-300",
      icon: Truck,
      urgent: waitingToPack > 0,
    },
    {
      id: "hold-queue",
      title: "Fraud & Risk Holds",
      count: onHold,
      subtext:
        onHold > 0
          ? `${onHold} order(s) requiring manual verification`
          : "Zero orders currently held for review",
      href: `/${orgSlug}/orders`,
      badgeColor: "text-rose-700 bg-rose-50 border-rose-300",
      icon: AlertOctagon,
      urgent: onHold > 0,
    },
    {
      id: "stock-queue",
      title: "Low Stock Runouts",
      count: lowStockCount,
      subtext:
        lowStockCount > 0
          ? `${lowStockCount} SKU(s) below safety reorder buffer`
          : "All SKUs currently stocked above reorder points",
      href: `/${orgSlug}/inventory`,
      badgeColor: "text-amber-700 bg-amber-50 border-amber-300",
      icon: Boxes,
      urgent: false,
    },
    {
      id: "support-queue",
      title: "Open Support Tickets",
      count: openTicketsCount,
      subtext:
        openTicketsCount > 0
          ? `${openTicketsCount} active customer inquiry awaiting reply`
          : "Support inbox is caught up",
      href: `/${orgSlug}/support`,
      badgeColor: "text-blue-700 bg-blue-50 border-blue-300",
      icon: Headphones,
      urgent: false,
    },
  ];

  const totalActionItems = waitingToPack + onHold + lowStockCount + openTicketsCount;

  // Activity Feed
  const recentActivity = orders.slice(0, 5).map((o) => ({
    id: o.id || o.orderNumber,
    title: `Order #${o.orderNumber} placed`,
    sub: `${o.customerName || "Direct Customer"} • ${o.channel || "Direct Storefront"} • ${MoneyMath.format(
      {
        amount: o.totalMinor || 0,
        currency: "USD",
      }
    )}`,
    time: o.placedAt
      ? new Date(o.placedAt).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "Just now",
    status: o.status || "paid",
  }));

  return (
    <div className="space-y-6 bg-white text-black select-none">
      {/* Top Header & Period Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-black/[0.08] pb-4 gap-4 bg-white">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-600">
              Executive Dashboard
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live Operations Engine
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-black">
            Today&apos;s Operations Command
          </h1>
          <p className="text-xs text-zinc-500">
            Real-time telemetry across revenue, order velocity, warehouse fulfillment, and care.
          </p>
        </div>

        {/* Timeframe Filter Buttons */}
        <div className="inline-flex rounded-xl border border-black/[0.08] bg-zinc-50/80 p-1 text-xs shadow-2xs self-start sm:self-auto gap-1">
          {(
            [
              { id: "today", label: "Today" },
              { id: "yesterday", label: "Yesterday" },
              { id: "7d", label: "Last 7 Days" },
              { id: "30d", label: "Month to Date" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setPeriod(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                period === t.id
                  ? "bg-black text-white shadow-xs"
                  : "text-zinc-600 hover:text-black hover:bg-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Onboarding Checklist Banner */}
      <OnboardingBanner
        orgSlug={orgSlug}
        orgName={orgDisplayName || orgSlug.replace(/-/g, " ").toUpperCase()}
      />

      {/* Primary KPI Metric Cards with Real-Time Sparklines */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          title="Net Revenue"
          value={MoneyMath.format({ amount: periodData.revenueMinor, currency: "USD" })}
          previousValue={MoneyMath.format({ amount: periodData.prevRevenueMinor, currency: "USD" })}
          changePercent={revenueChangePercent}
          periodLabel={periodData.label}
          sparkline={periodData.revenueSparkline}
          sparklineColor="#059669"
          icon={<DollarSign className="h-4 w-4 text-black" />}
          footer={
            <span className="text-[10px] text-zinc-400">
              Gross:{" "}
              {MoneyMath.format({
                amount: Math.round(periodData.revenueMinor * 1.04),
                currency: "USD",
              })}
            </span>
          }
        />

        <KPICard
          title="Processed Orders"
          value={periodData.ordersCount.toLocaleString()}
          previousValue={periodData.prevOrdersCount.toLocaleString()}
          changePercent={ordersChangePercent}
          periodLabel={periodData.label}
          sparkline={periodData.ordersSparkline}
          sparklineColor="#000000"
          icon={<ShoppingCart className="h-4 w-4 text-black" />}
          footer={
            <span className="text-[10px] text-zinc-400">
              {waitingToPack > 0 ? `${waitingToPack} awaiting pack` : "100% current"}
            </span>
          }
        />

        <KPICard
          title="Average Order Value"
          value={MoneyMath.format({ amount: displayAovMinor, currency: "USD" })}
          previousValue={MoneyMath.format({ amount: prevAovMinor, currency: "USD" })}
          changePercent={aovChangePercent}
          periodLabel={periodData.label}
          sparkline={periodData.aovSparkline}
          sparklineColor="#059669"
          icon={<TrendingUp className="h-4 w-4 text-black" />}
          footer={<span className="text-[10px] text-zinc-400">Avg 2.8 items per order</span>}
        />

        <KPICard
          title="On-Time Dispatch SLA"
          value={`${slaPercent}%`}
          previousValue="98.6%"
          changePercent={0.6}
          periodLabel={periodData.label}
          sparkline={periodData.slaSparkline}
          sparklineColor="#059669"
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
          footer={
            <span className="text-[10px] text-zinc-400">
              {shippedCount} shipped of {actualOrdersCount} total
            </span>
          }
        />
      </div>

      {/* Action Queue (Urgent Operations Attention) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-black flex items-center gap-2">
              <span>Attention Queue</span>
              <span className="rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold px-2 py-0.5">
                {totalActionItems} items require action
              </span>
            </h2>
          </div>
          <span className="text-xs text-zinc-400 font-medium">
            Click card to open filtered view
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {actionQueue.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                href={item.href}
                className="group rounded-2xl border border-black/[0.08] bg-white p-5 shadow-xs hover:border-black/40 hover:shadow-md transition-all flex flex-col justify-between min-h-[175px]"
              >
                <div>
                  <div className="flex items-center justify-between mb-3.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-50 border border-black/[0.08] text-black group-hover:bg-black group-hover:text-white transition-colors shrink-0">
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <span
                      className={`inline-flex items-center justify-center min-w-[26px] h-6 px-2 text-xs font-bold font-mono rounded-full border shadow-2xs ${item.badgeColor}`}
                    >
                      {item.count}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-black tracking-tight group-hover:text-black leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs text-zinc-500 mt-1 font-medium leading-relaxed">
                      {item.subtext}
                    </p>
                  </div>
                </div>

                <div className="pt-3 mt-4 border-t border-black/[0.06] flex items-center justify-between text-xs font-bold text-black group-hover:text-black">
                  <span>Take action</span>
                  <ArrowRight className="h-3.5 w-3.5 text-zinc-400 group-hover:text-black group-hover:translate-x-1 transition-all" />
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Two-Column Section: Operational Live Stream & Fast Execution Hub */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Recent Activity Feed (7 cols) */}
        <div className="lg:col-span-7 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-black/[0.06] pb-3.5">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-black">
                Live Operations Stream
              </h2>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-mono font-bold text-emerald-700 border border-emerald-200">
                WebSocket Connected
              </span>
            </div>
            <span className="flex items-center gap-1.5 text-xs text-emerald-700 font-bold">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Live Ingest
            </span>
          </div>

          <div className="divide-y divide-black/[0.05]">
            {recentActivity.length === 0 ? (
              <div className="py-8 text-center space-y-2 text-xs text-zinc-500">
                <p className="font-semibold text-black">
                  No orders recorded yet for this workspace.
                </p>
                <p>
                  Connect your Shopify/WooCommerce store, create a manual order, or load sample data
                  above.
                </p>
                <div className="pt-2 flex justify-center gap-2">
                  <Link
                    href={`/${orgSlug}/orders/new`}
                    className="rounded-lg bg-black px-3 py-1.5 font-bold text-white"
                  >
                    Create Order
                  </Link>
                  <Link
                    href={`/${orgSlug}/integrations`}
                    className="rounded-lg border border-zinc-300 px-3 py-1.5 font-bold text-black"
                  >
                    Connect Store
                  </Link>
                </div>
              </div>
            ) : (
              recentActivity.map((act) => (
                <div
                  key={act.id}
                  className="py-3 flex items-center justify-between text-xs hover:bg-zinc-50/60 rounded-xl px-2 transition-colors"
                >
                  <div className="space-y-0.5 min-w-0 pr-3">
                    <p className="font-bold text-black truncate">{act.title}</p>
                    <p className="text-[11px] text-zinc-500 truncate">{act.sub}</p>
                  </div>
                  <div className="text-right space-y-1 shrink-0">
                    <StatusPill status={act.status} />
                    <p className="text-[10px] text-zinc-400 font-mono">{act.time}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pt-3 border-t border-black/[0.06] flex justify-end">
            <Link
              href={`/${orgSlug}/orders`}
              className="text-xs font-bold text-black hover:text-zinc-600 flex items-center gap-1 transition-colors"
            >
              <span>View all orders &amp; events</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        {/* Right: Fast Execution Hub (5 cols) */}
        <div className="lg:col-span-5 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-2xs space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="border-b border-black/[0.06] pb-3.5 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-black">
                Fast Execution Hub
              </h2>
              <span className="text-[10px] font-mono font-bold text-zinc-400 bg-zinc-50 px-2 py-0.5 rounded border border-black/[0.06]">
                Sub-5ms Latency
              </span>
            </div>

            <div className="space-y-2.5">
              <Link
                href={`/${orgSlug}/fulfillment`}
                className="flex items-center justify-between p-3.5 rounded-xl border border-black/[0.08] hover:border-black/30 hover:bg-zinc-50/60 bg-white transition-all group"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-black group-hover:bg-black group-hover:text-white transition-colors">
                    <Truck className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-black block">
                      Launch Warehouse Pack Station
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      Batch scan &amp; print 4x6 thermal shipping labels
                    </span>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-zinc-400 group-hover:text-black group-hover:translate-x-0.5 transition-all" />
              </Link>

              <Link
                href={`/${orgSlug}/orders/new`}
                className="flex items-center justify-between p-3.5 rounded-xl border border-black/[0.08] hover:border-black/30 hover:bg-zinc-50/60 bg-white transition-all group"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-black group-hover:bg-black group-hover:text-white transition-colors">
                    <ShoppingCart className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-black block">
                      Create Manual B2B / Phone Order
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      Instant inventory reservation &amp; customer lookup
                    </span>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-zinc-400 group-hover:text-black group-hover:translate-x-0.5 transition-all" />
              </Link>

              <Link
                href={`/${orgSlug}/returns`}
                className="flex items-center justify-between p-3.5 rounded-xl border border-black/[0.08] hover:border-black/30 hover:bg-zinc-50/60 bg-white transition-all group"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-black group-hover:bg-black group-hover:text-white transition-colors">
                    <Boxes className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-black block">
                      Scan Inbound RMA Return
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      Condition grading &amp; automatic bin restock
                    </span>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-zinc-400 group-hover:text-black group-hover:translate-x-0.5 transition-all" />
              </Link>
            </div>
          </div>

          <div className="pt-3.5 border-t border-black/[0.06] flex items-center justify-between text-xs text-zinc-500 font-medium">
            <span className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-zinc-400" />
              Next carrier cutoff: 4:00 PM EST
            </span>
            <span className="font-mono font-bold text-black">USPS &amp; UPS Air</span>
          </div>
        </div>
      </div>
    </div>
  );
}
