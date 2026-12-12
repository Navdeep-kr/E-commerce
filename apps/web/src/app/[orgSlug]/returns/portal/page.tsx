"use client";

import { ReturnsService } from "@storefront-ops/core";
import { AlertCircle, ArrowRight, CheckCircle2, Download, Printer, RotateCcw } from "lucide-react";
import { useParams } from "next/navigation";
import React, { useState } from "react";

interface OrderLookupResult {
  orderNumber: string;
  orderDate: string;
  deliveryDateIso: string;
  customerName: string;
  customerEmail?: string;
  items: {
    orderItemId: string;
    sku: string;
    title: string;
    priceMinor: number;
    isFinalSale: boolean;
  }[];
}

export default function CustomerReturnPortal() {
  const params = useParams();
  const orgSlug = (params?.orgSlug as string) || "acme-commerce";

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [orderNumberInput, setOrderNumberInput] = useState("ORD-10892");
  const [zipInput, setZipInput] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);

  // Selected Order
  const [foundOrder, setFoundOrder] = useState<OrderLookupResult | null>(null);
  const [selectedItems, setSelectedItems] = useState<
    Record<string, { selected: boolean; reason: string }>
  >({});
  const [resolution, setResolution] = useState<"exchange" | "store_credit" | "refund">("exchange");
  const [exchangeSku, setExchangeSku] = useState("HOODIE-BLK-L");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Completed Return
  const [completedRma, setCompletedRma] = useState<{
    rmaNumber: string;
    refundAmountMinor: number;
    bonusCreditMinor?: number;
    resolution?: string;
    instructions?: string;
    labelUrl: string;
  } | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setSubmitError(null);
    setIsLookingUp(true);

    try {
      const qs = new URLSearchParams({
        lookup: "1",
        orgSlug,
        orderNumber: orderNumberInput.trim(),
        ...(zipInput.trim() ? { zip: zipInput.trim() } : {}),
      });
      const res = await fetch(`/api/returns?${qs.toString()}`);
      const data = await res.json();

      if (!res.ok || !data.order) {
        setLookupError(data.error || "Order not found. Please verify your order number.");
        return;
      }

      const orderData: OrderLookupResult = data.order;
      const eligibility = ReturnsService.validateReturnEligibility(
        orderData.deliveryDateIso,
        false
      );

      if (!eligibility.eligible) {
        setLookupError(eligibility.reason || "This order is past the 30-day return window.");
        return;
      }

      const initialSelected: Record<string, { selected: boolean; reason: string }> = {};
      orderData.items.forEach((it, idx) => {
        initialSelected[it.orderItemId] = { selected: idx === 0, reason: "wrong_size" };
      });
      setFoundOrder(orderData);
      setSelectedItems(initialSelected);
      setStep(2);
    } catch {
      setLookupError("Network error looking up your order.");
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleCreateReturn = async () => {
    if (!foundOrder) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const itemsToReturn = foundOrder.items
        .filter((it) => selectedItems[it.orderItemId]?.selected)
        .map((it) => ({
          orderItemId: it.orderItemId,
          sku: it.sku,
          quantity: 1,
          unitPriceMinor: it.priceMinor,
          reason:
            (selectedItems[it.orderItemId]?.reason as
              "wrong_size" | "damaged" | "not_as_described" | "changed_mind" | "defective") ||
            "wrong_size",
          isFinalSale: it.isFinalSale,
        }));

      if (itemsToReturn.length === 0) {
        setSubmitError("Please select at least 1 item to return.");
        setIsSubmitting(false);
        return;
      }

      const res = await fetch("/api/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgSlug,
          orderNumber: foundOrder.orderNumber,
          customerName: foundOrder.customerName,
          customerEmail: foundOrder.customerEmail || "customer@example.com",
          deliveryDateIso: foundOrder.deliveryDateIso,
          resolution,
          exchangeSku: resolution === "exchange" ? exchangeSku : undefined,
          items: itemsToReturn,
          deductShipping: false,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setCompletedRma({
          rmaNumber: data.rmaNumber,
          refundAmountMinor: data.refundSummary.netRefundMinor,
          bonusCreditMinor: data.bonusCreditMinor || 0,
          resolution: data.resolution || resolution,
          instructions: data.instructions,
          labelUrl: data.prepaidReturnLabelUrl,
        });
        setStep(3);
      } else {
        setSubmitError(data.error || "Failed to submit return request.");
      }
    } catch {
      setSubmitError("Network error submitting return request.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-black py-12 px-4 sm:px-6 lg:px-8 w-full">
      <div className="w-full max-w-4xl mx-auto space-y-8">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-bold text-black border border-zinc-300 shadow-xs">
            <RotateCcw className="h-3.5 w-3.5 text-black" />
            <span>Storefront Ops Returns Portal</span>
          </div>
          <h1 className="text-3xl font-black tracking-tight text-black">Returns & Exchanges</h1>
          <p className="text-sm text-zinc-600 font-medium">
            Fast, hassle-free returns within 30 days of delivery with prepaid shipping labels.
          </p>
        </div>

        {/* Step Indicator */}
        <div className="flex items-center justify-center gap-4 text-xs font-bold">
          <div
            className={`flex items-center gap-1.5 ${step >= 1 ? "text-black" : "text-zinc-400"}`}
          >
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full border text-xs font-mono font-bold ${
                step >= 1
                  ? "border-black bg-black text-white"
                  : "border-zinc-300 bg-white text-zinc-400"
              }`}
            >
              1
            </span>
            <span>Lookup</span>
          </div>
          <div className="h-0.5 w-8 bg-zinc-200" />
          <div
            className={`flex items-center gap-1.5 ${step >= 2 ? "text-black" : "text-zinc-400"}`}
          >
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full border text-xs font-mono font-bold ${
                step >= 2
                  ? "border-black bg-black text-white"
                  : "border-zinc-300 bg-white text-zinc-400"
              }`}
            >
              2
            </span>
            <span>Items & Reason</span>
          </div>
          <div className="h-0.5 w-8 bg-zinc-200" />
          <div
            className={`flex items-center gap-1.5 ${step >= 3 ? "text-black" : "text-zinc-400"}`}
          >
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full border text-xs font-mono font-bold ${
                step >= 3
                  ? "border-black bg-black text-white"
                  : "border-zinc-300 bg-white text-zinc-400"
              }`}
            >
              3
            </span>
            <span>Label & Instructions</span>
          </div>
        </div>

        {/* Step 1: Order Lookup */}
        {step === 1 && (
          <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm space-y-6">
            <div className="border-b border-zinc-200 pb-4">
              <h2 className="text-lg font-bold text-black">Find Your Order</h2>
              <p className="text-xs text-zinc-600 font-medium mt-1">
                Enter your order number and shipping zip code.
              </p>
            </div>

            {lookupError && (
              <div className="rounded-lg bg-white border border-red-400 p-3 text-xs text-red-600 font-medium flex items-center gap-2">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                <span>{lookupError}</span>
              </div>
            )}

            <form onSubmit={handleLookup} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-black mb-1.5">
                  Order Number
                </label>
                <input
                  type="text"
                  value={orderNumberInput}
                  onChange={(e) => setOrderNumberInput(e.target.value)}
                  placeholder="e.g. ORD-10892"
                  className="w-full rounded-lg bg-white border border-zinc-300 px-3.5 py-2.5 text-sm font-mono text-black placeholder-zinc-400 focus:border-black focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-black mb-1.5">
                  Delivery Zip / Postal Code (Optional)
                </label>
                <input
                  type="text"
                  value={zipInput}
                  onChange={(e) => setZipInput(e.target.value)}
                  placeholder="e.g. 11249"
                  className="w-full rounded-lg bg-white border border-zinc-300 px-3.5 py-2.5 text-sm font-mono text-black placeholder-zinc-400 focus:border-black focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isLookingUp}
                className="w-full rounded-lg bg-black py-3 text-sm font-bold text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors shadow-sm flex items-center justify-center gap-2"
              >
                <span>{isLookingUp ? "Looking up order..." : "Find Order"}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}

        {/* Step 2: Select Items */}
        {step === 2 && foundOrder && (
          <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm space-y-6">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-4">
              <div>
                <span className="font-mono text-xs font-bold text-black">
                  {foundOrder.orderNumber}
                </span>
                <h2 className="text-lg font-bold text-black">Select Items to Return</h2>
              </div>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-500">
                Eligible &bull; {foundOrder.orderDate}
              </span>
            </div>

            {submitError && (
              <div className="rounded-lg bg-white border border-red-400 p-3 text-xs text-red-600 font-medium flex items-center gap-2">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="space-y-4">
              {foundOrder.items.map((item) => {
                const isSelected = !!selectedItems[item.orderItemId]?.selected;
                return (
                  <div
                    key={item.orderItemId}
                    className={`rounded-xl border p-4 space-y-3 transition-colors bg-white ${
                      isSelected ? "border-2 border-black shadow-sm" : "border-zinc-200 opacity-80"
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) =>
                            setSelectedItems((prev) => ({
                              ...prev,
                              [item.orderItemId]: {
                                selected: e.target.checked,
                                reason: prev[item.orderItemId]?.reason || "wrong_size",
                              },
                            }))
                          }
                          className="h-4 w-4 rounded border-zinc-300 text-black focus:ring-0 cursor-pointer"
                        />
                        <div>
                          <p className="text-sm font-bold text-black">{item.title}</p>
                          <p className="font-mono text-xs text-zinc-600 font-medium">
                            SKU: {item.sku}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono font-bold text-sm text-black">
                        ${(item.priceMinor / 100).toFixed(2)}
                      </span>
                    </div>

                    {isSelected && (
                      <div className="pt-2 border-t border-zinc-200">
                        <label className="block text-xs font-bold text-black mb-1">
                          Reason for return:
                        </label>
                        <select
                          value={selectedItems[item.orderItemId]?.reason}
                          onChange={(e) =>
                            setSelectedItems((prev) => ({
                              ...prev,
                              [item.orderItemId]: {
                                ...prev[item.orderItemId],
                                reason: e.target.value,
                              },
                            }))
                          }
                          className="w-full rounded-md bg-white border border-zinc-300 px-3 py-1.5 text-xs text-black font-medium focus:border-black focus:outline-none"
                        >
                          <option value="wrong_size">Wrong size / Fit not as expected</option>
                          <option value="changed_mind">Changed my mind / No longer needed</option>
                          <option value="not_as_described">
                            Item does not match website photo
                          </option>
                          <option value="damaged">Damaged during shipping</option>
                          <option value="defective">Defective material / zipper / stitching</option>
                        </select>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Revenue-Saving Resolution Selector */}
            <div className="space-y-3 border-t border-zinc-200 pt-4">
              <span className="block text-xs font-bold uppercase tracking-wider text-black">
                Choose Resolution Method
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setResolution("exchange")}
                  className={`rounded-xl border p-3.5 text-left transition-all ${
                    resolution === "exchange"
                      ? "border-2 border-black bg-zinc-50 shadow-xs"
                      : "border-zinc-200 bg-white"
                  }`}
                >
                  <span className="font-bold text-black block">
                    Instant Size / Variant Exchange
                  </span>
                  <span className="text-[11px] text-emerald-700 font-semibold block mt-0.5">
                    Fastest dispatch &bull; Reserves stock immediately
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setResolution("store_credit")}
                  className={`rounded-xl border p-3.5 text-left transition-all ${
                    resolution === "store_credit"
                      ? "border-2 border-black bg-zinc-50 shadow-xs"
                      : "border-zinc-200 bg-white"
                  }`}
                >
                  <span className="font-bold text-black block">Store Credit (+10% Bonus)</span>
                  <span className="text-[11px] text-orange-600 font-semibold block mt-0.5">
                    Get 10% extra instant shopping credit
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setResolution("refund")}
                  className={`rounded-xl border p-3.5 text-left transition-all ${
                    resolution === "refund"
                      ? "border-2 border-black bg-zinc-50 shadow-xs"
                      : "border-zinc-200 bg-white"
                  }`}
                >
                  <span className="font-bold text-black block">Original Payment Refund</span>
                  <span className="text-[11px] text-zinc-500 block mt-0.5">
                    Processed back to card in 3-5 business days
                  </span>
                </button>
              </div>

              {resolution === "exchange" && (
                <div className="pt-1">
                  <label className="block text-xs font-bold text-black mb-1">
                    Replacement SKU / Size:
                  </label>
                  <select
                    value={exchangeSku}
                    onChange={(e) => setExchangeSku(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-mono text-black"
                  >
                    <option value="HOODIE-BLK-L">HOODIE-BLK-L (Black / Large)</option>
                    <option value="HOODIE-BLK-M">HOODIE-BLK-M (Black / Medium)</option>
                    <option value="TEE-WHT-M">TEE-WHT-M (White / Medium)</option>
                    <option value="TEE-WHT-L">TEE-WHT-L (White / Large)</option>
                  </select>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-zinc-200 pt-4">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs font-bold text-zinc-600 hover:text-black transition-colors"
              >
                &larr; Back to lookup
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleCreateReturn}
                className="rounded-lg bg-black px-6 py-2.5 text-sm font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm"
              >
                {isSubmitting ? "Generating Return Label..." : "Submit & Get Return Label"}
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Success & Download Label */}
        {step === 3 && completedRma && (
          <div className="rounded-2xl border-2 border-emerald-500 bg-white p-8 shadow-sm text-center space-y-6">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white border-2 border-emerald-500 text-emerald-600">
              <CheckCircle2 className="h-10 w-10" />
            </div>

            <div>
              <h2 className="text-2xl font-black text-black">Return Approved & Label Ready!</h2>
              <p className="mt-1 text-sm text-zinc-600 font-medium">
                RMA Number:{" "}
                <span className="font-mono font-bold text-black">{completedRma.rmaNumber}</span>
              </p>
            </div>

            <div className="rounded-xl bg-zinc-50 p-4 border border-zinc-200 text-left space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-zinc-600 font-medium">Resolution Selected:</span>
                <span className="font-bold text-black uppercase">
                  {String(completedRma.resolution || "refund").replace("_", " ")}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-600 font-medium">Value / Credit:</span>
                <span className="font-mono font-bold text-emerald-600">
                  $
                  {(
                    ((completedRma.refundAmountMinor || 0) + (completedRma.bonusCreditMinor || 0)) /
                    100
                  ).toFixed(2)}
                  {completedRma.bonusCreditMinor
                    ? ` (incl. +$${(completedRma.bonusCreditMinor / 100).toFixed(2)} bonus)`
                    : ""}
                </span>
              </div>
              {completedRma.instructions && (
                <p className="text-[11px] text-zinc-600 pt-1 border-t border-zinc-200">
                  {completedRma.instructions}
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <a
                href={completedRma.labelUrl}
                target="_blank"
                rel="noreferrer"
                className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-lg bg-black px-5 py-3 text-sm font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm"
              >
                <Download className="h-4 w-4" />
                <span>Download Prepaid Label (PDF)</span>
              </a>

              <button
                onClick={() => window.print()}
                className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-5 py-3 text-sm font-bold text-black hover:bg-zinc-100 transition-colors shadow-sm"
              >
                <Printer className="h-4 w-4" />
                <span>Print Instructions</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
