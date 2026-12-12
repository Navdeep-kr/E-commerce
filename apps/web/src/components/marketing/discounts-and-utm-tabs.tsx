"use client";

import React from "react";
import { Copy } from "lucide-react";
import type { DiscountRule } from "@storefront-ops/core";

export function DiscountsTab({ discounts }: { discounts: DiscountRule[] }) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-sm">
        <table className="w-full text-left text-sm bg-white">
          <thead className="border-b border-zinc-200 bg-white text-xs font-bold text-black uppercase tracking-wider">
            <tr>
              <th className="py-3 px-4">Coupon Code</th>
              <th className="py-3 px-4">Discount Type</th>
              <th className="py-3 px-4">Value</th>
              <th className="py-3 px-4">Min Spend</th>
              <th className="py-3 px-4">Stacking Policy</th>
              <th className="py-3 px-4">Usage</th>
              <th className="py-3 px-4 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 font-medium bg-white">
            {discounts.map((d) => (
              <tr key={d.id} className="hover:bg-zinc-50 transition-colors bg-white">
                <td className="py-3.5 px-4 font-mono font-bold text-black">{d.code}</td>
                <td className="py-3.5 px-4 text-xs text-zinc-600 capitalize font-medium">
                  {d.type.replace("_", " ")}
                </td>
                <td className="py-3.5 px-4 font-mono font-bold text-black">
                  {d.type === "percentage"
                    ? `${d.value}% Off`
                    : d.type === "fixed_amount"
                      ? `$${(d.value / 100).toFixed(2)} Off`
                      : d.type === "free_shipping"
                        ? "Free Shipping"
                        : "Tiered Threshold"}
                </td>
                <td className="py-3.5 px-4 font-mono text-xs text-zinc-600 font-medium">
                  {d.minSpendMinor ? `$${(d.minSpendMinor / 100).toFixed(2)}` : "None"}
                </td>
                <td className="py-3.5 px-4">
                  {d.stackingRule === "exclusive" ? (
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-red-600 border border-red-500">
                      Exclusive (No Stacking)
                    </span>
                  ) : d.stackingRule === "stackable_with_shipping" ? (
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-orange-600 border border-orange-400">
                      Stacks with Shipping
                    </span>
                  ) : (
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-500">
                      Unrestricted Stacking
                    </span>
                  )}
                </td>
                <td className="py-3.5 px-4 font-mono text-xs text-black font-semibold">
                  {d.currentUsageCount || 0} / {d.maxUsageTotal || "∞"}
                </td>
                <td className="py-3.5 px-4 text-right">
                  <span className="rounded bg-white border border-zinc-300 text-[11px] font-bold text-black px-2 py-0.5">
                    Active
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface UtmBuilderTabProps {
  utmBaseUrl: string;
  utmCampaign: string;
  utmSource: string;
  utmMedium: string;
  utmGenerated: string;
  onBaseUrlChange: (val: string) => void;
  onCampaignChange: (val: string) => void;
  onSourceChange: (val: string) => void;
  onMediumChange: (val: string) => void;
  onCopySuccess: () => void;
}

export function UtmBuilderTab({
  utmBaseUrl,
  utmCampaign,
  utmSource,
  utmMedium,
  utmGenerated,
  onBaseUrlChange,
  onCampaignChange,
  onSourceChange,
  onMediumChange,
  onCopySuccess,
}: UtmBuilderTabProps) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-5 shadow-sm">
      <div>
        <h3 className="text-base font-bold text-black">Marketing Campaign Link Builder</h3>
        <p className="text-xs text-zinc-600 mt-0.5 font-medium">
          Generate standardized UTM links for Meta, Google, Amazon/Flipkart Ads, WhatsApp CRM,
          Klaviyo, and Creators.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <div>
          <label className="block text-black font-bold mb-1">Destination URL:</label>
          <input
            type="text"
            value={utmBaseUrl}
            onChange={(e) => onBaseUrlChange(e.target.value)}
            className="w-full rounded-lg bg-white border border-zinc-300 p-2.5 text-black font-mono focus:border-black focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-black font-bold mb-1">Campaign Name (utm_campaign):</label>
          <input
            type="text"
            value={utmCampaign}
            onChange={(e) => onCampaignChange(e.target.value)}
            className="w-full rounded-lg bg-white border border-zinc-300 p-2.5 text-black font-mono focus:border-black focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-black font-bold mb-1">Source (utm_source):</label>
          <input
            type="text"
            value={utmSource}
            onChange={(e) => onSourceChange(e.target.value)}
            placeholder="instagram, google, whatsapp, amazon_ads"
            className="w-full rounded-lg bg-white border border-zinc-300 p-2.5 text-black font-mono focus:border-black focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-black font-bold mb-1">Medium (utm_medium):</label>
          <input
            type="text"
            value={utmMedium}
            onChange={(e) => onMediumChange(e.target.value)}
            placeholder="paid_social, cpc, crm_broadcast, email"
            className="w-full rounded-lg bg-white border border-zinc-300 p-2.5 text-black font-mono focus:border-black focus:outline-none"
          />
        </div>
      </div>

      <div className="rounded-lg bg-zinc-50 p-4 border border-zinc-200 space-y-2">
        <span className="text-xs font-bold text-black">Generated Tracking Link:</span>
        <div className="flex items-center justify-between gap-3 font-mono text-xs text-black bg-white p-2.5 rounded border border-zinc-300 break-all">
          <span>{utmGenerated}</span>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(utmGenerated);
              onCopySuccess();
            }}
            className="flex items-center gap-1 rounded bg-black hover:bg-zinc-800 text-white px-3 py-1 text-xs font-bold whitespace-nowrap shadow-xs transition-colors"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copy</span>
          </button>
        </div>
      </div>
    </div>
  );
}
