"use client";

import React from "react";
import { ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import { Sparkline } from "@/components/ui/sparkline";

export interface KPICardProps {
  title: string;
  value: string;
  previousValue?: string;
  changePercent?: number;
  periodLabel?: string;
  description?: string;
  trend?: {
    value: number;
    isPositive?: boolean;
    label?: string;
  };
  icon?: React.ReactNode;
  alert?: boolean;
  sparkline?: number[];
  sparklineColor?: string;
  badge?: string;
  footer?: React.ReactNode;
  className?: string;
}

export function KPICard({
  title,
  value,
  previousValue,
  changePercent,
  periodLabel = "vs previous period",
  description,
  trend,
  icon,
  alert = false,
  sparkline,
  sparklineColor,
  badge,
  footer,
  className = "",
}: KPICardProps) {
  // Support both changePercent and trend object
  const effectiveChange = trend ? trend.value : changePercent;
  const isPositive = trend
    ? (trend.isPositive ?? trend.value > 0)
    : changePercent !== undefined && changePercent > 0;
  const isNegative = trend
    ? !isPositive && trend.value !== 0
    : changePercent !== undefined && changePercent < 0;

  // Determine line color if not explicitly provided
  const computedSparklineColor =
    sparklineColor || (isPositive ? "#059669" : isNegative ? "#dc2626" : "#000000");

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border bg-white p-5 shadow-xs transition-all hover:shadow-md hover:border-black/30 flex flex-col justify-between ${
        alert ? "border-orange-500 bg-orange-50/20" : "border-black/[0.08]"
      } ${className}`}
    >
      {/* Top Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold uppercase tracking-wider text-zinc-500 truncate">
            {title}
          </span>
          {badge && (
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-black border border-black/[0.08]">
              {badge}
            </span>
          )}
        </div>
        {icon && (
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-50 text-zinc-700 border border-black/[0.06] shrink-0">
            {icon}
          </div>
        )}
      </div>

      {/* Main Metric & Sparkline Row */}
      <div className="mt-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="text-2xl font-black font-mono tracking-tight text-black truncate">
            {value}
          </div>

          {effectiveChange !== undefined && (
            <div className="mt-1.5 flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold border ${
                  isPositive
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : isNegative
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : "bg-zinc-50 text-zinc-700 border-zinc-200"
                }`}
              >
                {isPositive && <ArrowUpRight className="h-3 w-3 text-emerald-600" />}
                {isNegative && <ArrowDownRight className="h-3 w-3 text-rose-600" />}
                {!isPositive && !isNegative && <Minus className="h-3 w-3 text-zinc-500" />}
                <span>
                  {effectiveChange > 0 ? "+" : ""}
                  {effectiveChange}%
                </span>
              </span>

              {periodLabel && (
                <span className="text-[11px] text-zinc-400 font-medium truncate">
                  {periodLabel}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Optional SVG Sparkline */}
        {sparkline && sparkline.length >= 2 && (
          <div className="shrink-0 mb-1">
            <Sparkline
              data={sparkline}
              width={105}
              height={38}
              color={computedSparklineColor}
              strokeWidth={2}
            />
          </div>
        )}
      </div>

      {/* Optional Description or Previous Value Footer */}
      {(description || previousValue || footer) && (
        <div className="mt-3.5 pt-3 border-t border-black/[0.05] text-[11px] text-zinc-500 flex items-center justify-between">
          {description && <span className="font-medium truncate">{description}</span>}
          {previousValue && (
            <span>
              Previous: <strong className="font-mono text-black font-bold">{previousValue}</strong>
            </span>
          )}
          {footer && <div>{footer}</div>}
        </div>
      )}
    </div>
  );
}

// Export explicit function component alias for backwards compatibility
export function KpiCard(props: KPICardProps) {
  return <KPICard {...props} />;
}

export default KPICard;
