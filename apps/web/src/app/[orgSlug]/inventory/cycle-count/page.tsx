"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ScanBarcode, CheckCircle2, AlertTriangle, ArrowLeft, Save } from "lucide-react";
import { BarcodeScannerModal } from "@/components/ui/barcode-scanner-modal";

interface CountRow {
  sku: string;
  title: string;
  bin: string;
  expected: number;
  counted: number;
}

export default function CycleCountPage() {
  const params = useParams();
  const orgSlug = (params?.orgSlug as string) || "acme-commerce";

  const [items, setItems] = useState<CountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [activeSkuForScan, setActiveSkuForScan] = useState<string | undefined>();
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadInventory = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/inventory");
      const data = res.ok ? await res.json() : null;
      if (Array.isArray(data?.items)) {
        setItems(
          (
            data.items as Array<{
              sku: string;
              title?: string;
              binLocation?: string;
              onHand?: number;
            }>
          ).map((inv) => ({
            sku: inv.sku,
            title: inv.title || inv.sku,
            bin: inv.binLocation || "A-01-01",
            expected: Number(inv.onHand ?? 0),
            counted: Number(inv.onHand ?? 0),
          }))
        );
      }
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInventory();
  }, [orgSlug]);

  function incrementCount(sku: string) {
    setItems((prev) =>
      prev.map((it) => (it.sku === sku ? { ...it, counted: it.counted + 1 } : it))
    );
  }

  function decrementCount(sku: string) {
    setItems((prev) =>
      prev.map((it) => (it.sku === sku ? { ...it, counted: Math.max(0, it.counted - 1) } : it))
    );
  }

  function handleScan(code: string) {
    const found = items.find((it) => it.sku.toLowerCase() === code.trim().toLowerCase());
    if (found) {
      incrementCount(found.sku);
      setStatusMessage(`Scanned ${found.sku}: physical count incremented.`);
    } else {
      setStatusMessage(`Barcode/SKU "${code}" is not in this cycle count batch.`);
    }
  }

  async function handleApproveCount() {
    const variances = items.filter((it) => it.counted !== it.expected);
    if (variances.length === 0) {
      setStatusMessage("Cycle count verified: zero discrepancies found across all SKUs.");
      return;
    }

    setIsSaving(true);
    setStatusMessage(null);
    let adjustedCount = 0;
    try {
      for (const row of variances) {
        const delta = row.counted - row.expected;
        const res = await fetch("/api/inventory/adjust", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sku: row.sku,
            quantityDelta: delta,
            reason: "correction",
            referenceType: "cycle_count",
            notes: `Zone cycle count reconciliation (expected ${row.expected}, counted ${row.counted})`,
          }),
        });
        if (res.ok) adjustedCount++;
      }
      await loadInventory();
      setStatusMessage(
        `Cycle count approved: reconciled ${adjustedCount} variance SKU(s) and broadcasted updated stock levels.`
      );
    } catch {
      setStatusMessage("Failed to save cycle count adjustments.");
    } finally {
      setIsSaving(false);
    }
  }

  const totalVariance = items.reduce((acc, it) => acc + Math.abs(it.counted - it.expected), 0);

  return (
    <div className="space-y-6 w-full bg-white text-black">
      {/* Top Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href={`/${orgSlug}/inventory`}
            className="rounded-md border border-zinc-300 p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-black transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-black">Warehouse Cycle Count</h1>
            <p className="text-xs text-zinc-600">
              Scan bin items with barcode reader to reconcile live physical counts against workspace
              inventory.
            </p>
          </div>
        </div>

        <button
          onClick={() => {
            setActiveSkuForScan(undefined);
            setScannerOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-md bg-black px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm"
        >
          <ScanBarcode className="h-4 w-4" />
          <span>Launch Scanner</span>
        </button>
      </div>

      {statusMessage && (
        <div className="rounded-xl border border-emerald-400 bg-white p-3 text-xs font-bold text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Summary KPI Banner */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <span className="text-xs font-semibold text-zinc-500 uppercase">Items in Count</span>
          <p className="mt-1 text-2xl font-bold font-mono text-black">{items.length}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <span className="text-xs font-semibold text-zinc-500 uppercase">Discrepancy Units</span>
          <p
            className={`mt-1 text-2xl font-bold font-mono ${totalVariance > 0 ? "text-orange-600" : "text-emerald-600"}`}
          >
            {totalVariance} units
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <span className="text-xs font-semibold text-zinc-500 uppercase">Audit Status</span>
          <p className="mt-1 text-sm font-bold text-black">
            {totalVariance === 0 ? "Matched" : "Variance Pending Approval"}
          </p>
        </div>
      </div>

      {/* Count Items List */}
      <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-sm">
        <div className="divide-y divide-zinc-200">
          {loading ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              Loading workspace inventory...
            </div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              No SKUs in inventory yet. Add products in Catalog first.
            </div>
          ) : (
            items.map((row) => {
              const variance = row.counted - row.expected;
              return (
                <div key={row.sku} className="flex items-center justify-between p-4 text-xs">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-black font-mono">{row.sku}</span>
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-mono text-zinc-600">
                        Bin: {row.bin}
                      </span>
                    </div>
                    <div className="text-zinc-600">{row.title}</div>
                  </div>

                  <div className="flex items-center gap-6">
                    <div className="text-right">
                      <span className="block text-[10px] text-zinc-500">Expected</span>
                      <span className="font-mono font-medium text-black">{row.expected}</span>
                    </div>

                    {/* Touch Counter Buttons */}
                    <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-white p-1">
                      <button
                        onClick={() => decrementCount(row.sku)}
                        className="h-7 w-7 rounded bg-zinc-100 text-black font-bold hover:bg-zinc-200 text-center"
                      >
                        -
                      </button>
                      <span className="w-10 text-center font-mono font-bold text-sm text-black">
                        {row.counted}
                      </span>
                      <button
                        onClick={() => incrementCount(row.sku)}
                        className="h-7 w-7 rounded bg-black text-white font-bold hover:bg-zinc-800 text-center"
                      >
                        +
                      </button>
                    </div>

                    {/* Variance Indicator */}
                    <div className="w-20 text-right">
                      {variance === 0 ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Matched
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-orange-600 font-bold font-mono">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {variance > 0 ? `+${variance}` : variance}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer submission bar */}
        <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 p-4">
          <span className="text-xs text-zinc-600">
            Approving saves real stock adjustments and broadcasts updated quantities across
            connected sales channels.
          </span>
          <button
            disabled={isSaving || loading || items.length === 0}
            onClick={handleApproveCount}
            className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors shadow-sm"
          >
            <Save className="h-4 w-4" />
            <span>{isSaving ? "Reconciling..." : "Approve & Reconcile Count"}</span>
          </button>
        </div>
      </div>

      {/* Barcode scanner */}
      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleScan}
        expectedCode={activeSkuForScan}
      />
    </div>
  );
}
