"use client";

import React from "react";
import { RefreshCw } from "lucide-react";

export interface StockSyncSummary {
  totalSynced: number;
  queuedRetryCount: number;
  protectedChannelsCount: number;
  lastBroadcastAt: string | null;
}

export interface StockSyncEventRow {
  id: string;
  sku: string;
  store_name: string;
  protocol: string;
  trigger_source: string;
  warehouse_available: number;
  pushed_quantity: number;
  safety_buffer: number;
  status: string;
  synced_at?: string;
  created_at: string;
}

interface StockSyncTabProps {
  stockSyncSummary: StockSyncSummary;
  stockSyncEvents: StockSyncEventRow[];
  isBroadcastingStock: boolean;
  onBroadcastAll: () => void;
  onRetryQueue: () => void;
}

export function StockSyncTab({
  stockSyncSummary,
  stockSyncEvents,
  isBroadcastingStock,
  onBroadcastAll,
  onRetryQueue,
}: StockSyncTabProps) {
  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl border border-zinc-200 bg-white shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-black">Real-Time Omnichannel Stock Broadcast</h3>
          <p className="text-xs text-zinc-600 mt-0.5">
            Automatically pushes available stock (minus per-channel safety buffer) across Amazon,
            Flipkart, Meesho, Shopify &amp; WooCommerce whenever orders, PO receipts, returns, or
            warehouse counts change.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {stockSyncSummary.queuedRetryCount > 0 && (
            <button
              type="button"
              onClick={onRetryQueue}
              className="rounded-lg border border-orange-400 bg-white px-3 py-1.5 text-xs font-bold text-orange-600 hover:bg-orange-50 transition-colors"
            >
              Retry Queued ({stockSyncSummary.queuedRetryCount})
            </button>
          )}
          <button
            type="button"
            disabled={isBroadcastingStock}
            onClick={onBroadcastAll}
            className="inline-flex items-center gap-1.5 rounded-lg bg-black px-3.5 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors shadow-sm"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isBroadcastingStock ? "animate-spin" : ""}`} />
            <span>{isBroadcastingStock ? "Broadcasting..." : "Push All SKUs to Channels"}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="rounded-xl border border-zinc-200 bg-white p-3.5">
          <p className="text-[10px] font-bold uppercase text-zinc-500">Protected Sales Channels</p>
          <p className="text-lg font-bold font-mono text-black mt-0.5">
            {stockSyncSummary.protectedChannelsCount}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-3.5">
          <p className="text-[10px] font-bold uppercase text-zinc-500">Completed Stock Pushes</p>
          <p className="text-lg font-bold font-mono text-emerald-600 mt-0.5">
            {stockSyncSummary.totalSynced}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-3.5">
          <p className="text-[10px] font-bold uppercase text-zinc-500">Buffered / Retry Queue</p>
          <p
            className={`text-lg font-bold font-mono mt-0.5 ${stockSyncSummary.queuedRetryCount > 0 ? "text-orange-600" : "text-black"}`}
          >
            {stockSyncSummary.queuedRetryCount}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-sm">
        <table className="w-full text-left text-xs bg-white">
          <thead className="border-b border-zinc-200 bg-white font-bold text-black uppercase tracking-wider">
            <tr>
              <th className="py-3 px-4">SKU</th>
              <th className="py-3 px-4">Target Channel &amp; Protocol</th>
              <th className="py-3 px-4">Trigger Event</th>
              <th className="py-3 px-4">Warehouse → Pushed Qty</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 font-medium bg-white">
            {stockSyncEvents.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-zinc-500 font-semibold bg-white">
                  No outbound stock pushes logged yet. Connect an inventory channel (Amazon,
                  Flipkart, Meesho, Shopify) and adjust stock, place an order, or click &ldquo;Push
                  All SKUs to Channels&rdquo;.
                </td>
              </tr>
            ) : (
              stockSyncEvents.map((ev) => (
                <tr key={ev.id} className="hover:bg-zinc-50 transition-colors bg-white">
                  <td className="py-3 px-4 font-mono font-bold text-black">{ev.sku}</td>
                  <td className="py-3 px-4">
                    <span className="font-bold text-black block">{ev.store_name}</span>
                    <span className="text-[10px] text-zinc-500 font-mono">{ev.protocol}</span>
                  </td>
                  <td className="py-3 px-4 text-zinc-700">{ev.trigger_source}</td>
                  <td className="py-3 px-4 font-mono">
                    <span className="text-zinc-500">{ev.warehouse_available}</span>
                    <span className="mx-1.5 text-zinc-400">→</span>
                    <span className="font-bold text-black">{ev.pushed_quantity}</span>
                    {ev.safety_buffer > 0 && (
                      <span className="ml-1.5 text-[10px] text-zinc-500">
                        (-{ev.safety_buffer} buf)
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    {ev.status === "synced" ? (
                      <span className="rounded-full border border-emerald-400 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Synced
                      </span>
                    ) : (
                      <span className="rounded-full border border-orange-400 px-2 py-0.5 text-[10px] font-bold text-orange-600">
                        Queued Retry
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[10px] text-zinc-500">
                    {new Date(ev.synced_at || ev.created_at).toLocaleTimeString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
