"use client";

import React from "react";
import { ShieldCheck } from "lucide-react";

export interface DlqItemRow {
  id: string;
  eventId: string;
  integrationName: string;
  errorMessage: string;
  retryCount: number;
}

export function DeadLetterQueueTab({
  dlqItems,
  onRetryDlq,
}: {
  dlqItems: DlqItemRow[];
  onRetryDlq: (id: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl border border-zinc-200 bg-white shadow-sm">
        <h3 className="text-base font-bold text-black">Dead Letter Queue (DLQ)</h3>
        <p className="text-xs text-zinc-600 mt-0.5">
          Malformed or unprocessable webhook events quarantined for inspection with manual replay
          capability.
        </p>
      </div>

      <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-sm">
        <table className="w-full text-left text-sm bg-white">
          <thead className="border-b border-zinc-200 bg-white text-xs font-bold text-black uppercase tracking-wider">
            <tr>
              <th className="py-3 px-4">Event ID</th>
              <th className="py-3 px-4">Integration</th>
              <th className="py-3 px-4">Error Reason</th>
              <th className="py-3 px-4">Retries</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 font-medium text-xs bg-white">
            {dlqItems.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-zinc-500 font-semibold bg-white">
                  Zero items in Dead Letter Queue! All webhook streams healthy.
                </td>
              </tr>
            ) : (
              dlqItems.map((item) => (
                <tr key={item.id} className="hover:bg-zinc-50 transition-colors bg-white">
                  <td className="py-3.5 px-4 font-mono font-bold text-red-600">{item.eventId}</td>
                  <td className="py-3.5 px-4 text-black font-semibold">{item.integrationName}</td>
                  <td className="py-3.5 px-4 text-red-600">{item.errorMessage}</td>
                  <td className="py-3.5 px-4 font-mono text-zinc-600">
                    {item.retryCount} attempts
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      onClick={() => onRetryDlq(item.id)}
                      className="rounded-md bg-black hover:bg-zinc-800 text-white px-3 py-1 text-xs font-bold transition-colors shadow-sm"
                    >
                      Retry Event
                    </button>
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

export function OutageSimulationTab({
  isSimulatedOutage,
  queuedRetryCount,
  onToggleOutage,
  onFlushQueue,
}: {
  isSimulatedOutage: boolean;
  queuedRetryCount: number;
  onToggleOutage: (active: boolean) => void;
  onFlushQueue: () => void;
}) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-6 shadow-sm">
      <div>
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          <h3 className="text-base font-bold text-black">
            Network Outage &amp; Event Replay Simulator
          </h3>
        </div>
        <p className="text-xs text-zinc-600 mt-1">
          Verify resilience against external marketplace downtime, network partitions, and duplicate
          webhooks.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="font-bold text-sm text-black">1. External Connection State</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-bold border ${
                isSimulatedOutage
                  ? "bg-white border-red-500 text-red-600"
                  : "bg-white border-emerald-500 text-emerald-600"
              }`}
            >
              {isSimulatedOutage ? "DOWNTIME ACTIVE" : "ONLINE"}
            </span>
          </div>
          <p className="text-xs text-zinc-600">
            Simulate a marketplace API 503 degradation. Outgoing stock movements are automatically
            buffered into an in-memory queue.
          </p>
          <button
            onClick={() => onToggleOutage(!isSimulatedOutage)}
            className={`w-full rounded-lg px-4 py-2 text-xs font-bold transition-colors border shadow-sm ${
              isSimulatedOutage
                ? "bg-white border-emerald-500 text-emerald-700 hover:bg-emerald-50"
                : "bg-white border-red-500 text-red-600 hover:bg-red-50"
            }`}
          >
            {isSimulatedOutage ? "Restore Network Connection" : "Trigger Simulated Outage"}
          </button>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="font-bold text-sm text-black">2. Buffered Update Queue</span>
            <span className="font-mono text-sm font-bold text-black">
              {queuedRetryCount} pending
            </span>
          </div>
          <p className="text-xs text-zinc-600">
            During external platform recovery, queued stock synchronizations and order
            acknowledgments are flushed sequentially with idempotency checks.
          </p>
          <button
            disabled={queuedRetryCount === 0 || isSimulatedOutage}
            onClick={onFlushQueue}
            className="w-full rounded-lg bg-black px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-40 transition-colors shadow-sm"
          >
            {queuedRetryCount > 0
              ? `Flush & Sync Queue (${queuedRetryCount})`
              : "Queue Empty (Synchronized)"}
          </button>
        </div>
      </div>
    </div>
  );
}
