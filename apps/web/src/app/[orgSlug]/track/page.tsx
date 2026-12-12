"use client";

import {
  AlertCircle,
  Clock,
  Loader2,
  MapPin,
  Package,
  RotateCcw,
  Search,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import React, { Suspense, useCallback, useEffect, useState } from "react";

interface TrackingOrderView {
  organizationName?: string;
  orderNumber: string;
  status: string;
  placedAt?: string;
  carrier?: string;
  trackingNumber?: string;
  estimatedDelivery?: string;
  customerName?: string;
  destinationSummary?: string;
  destinationCity?: string;
  destinationCountry?: string;
  lines: Array<{ title: string; quantity: number }>;
  timeline: Array<{ id: string; event: string; time: string }>;
}

function TrackingPortalInner() {
  const params = useParams();
  const searchParams = useSearchParams();
  const orgSlug = (params?.orgSlug as string) || "acme-commerce";
  const initialOrder = searchParams.get("order") || "";

  const [orderNumber, setOrderNumber] = useState(initialOrder);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracking, setTracking] = useState<TrackingOrderView | null>(null);

  const lookupOrder = useCallback(
    async (ordNum: string, custEmail?: string) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ orgSlug, orderNumber: ordNum });
        if (custEmail?.trim()) qs.set("email", custEmail.trim());
        const res = await fetch(`/api/track?${qs.toString()}`);
        const data = await res.json();
        if (!res.ok) {
          setTracking(null);
          setError(data.error || "Order not found");
        } else {
          setTracking(data.tracking);
        }
      } catch {
        setError("Unable to reach order tracking service.");
      } finally {
        setLoading(false);
      }
    },
    [orgSlug]
  );

  useEffect(() => {
    if (initialOrder) {
      void lookupOrder(initialOrder);
    }
  }, [initialOrder, lookupOrder]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!orderNumber.trim()) return;
    void lookupOrder(orderNumber.trim(), email);
  }

  const stepIndex = !tracking
    ? 0
    : tracking.status === "delivered"
      ? 3
      : tracking.status === "shipped"
        ? 2
        : ["packed", "ready_to_pack"].includes(tracking.status)
          ? 1
          : 0;

  return (
    <div className="min-h-screen bg-white text-black py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-zinc-300 px-3 py-1 text-xs font-bold">
            <Truck className="h-3.5 w-3.5 text-black" />
            <span>Self-Serve Order Tracking Portal</span>
          </div>
          <h1 className="text-3xl font-black tracking-tight text-black">Track Your Order</h1>
          <p className="text-xs text-zinc-600">
            Enter your order number for real-time warehouse packing and carrier delivery milestones.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm grid grid-cols-1 sm:grid-cols-12 gap-3"
        >
          <input
            type="text"
            required
            placeholder="Order # (e.g. ORD-10892)"
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            className="sm:col-span-5 rounded-lg border border-zinc-300 px-3.5 py-2.5 text-xs font-mono text-black"
          />
          <input
            type="email"
            placeholder="Email (optional verification)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="sm:col-span-4 rounded-lg border border-zinc-300 px-3.5 py-2.5 text-xs text-black"
          />
          <button
            type="submit"
            disabled={loading}
            className="sm:col-span-3 rounded-lg bg-black px-4 py-2.5 text-xs font-bold text-white hover:bg-zinc-800 inline-flex items-center justify-center gap-1.5"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            <span>Track Order</span>
          </button>
        </form>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-white p-4 text-xs font-semibold text-red-600">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {tracking && (
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 pb-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  {tracking.organizationName || orgSlug}
                </span>
                <h2 className="text-xl font-black font-mono text-black">{tracking.orderNumber}</h2>
                <p className="text-xs text-zinc-500">
                  Placed{" "}
                  {tracking.placedAt
                    ? new Date(tracking.placedAt).toLocaleDateString()
                    : "Recently"}{" "}
                  &bull; Destination: {tracking.destinationCity || ""}
                  {tracking.destinationCity && tracking.destinationCountry ? ", " : ""}
                  {tracking.destinationCountry || tracking.destinationSummary || ""}
                </p>
              </div>
              <span className="rounded-full border border-green-300 px-3 py-1 text-xs font-bold text-green-700 capitalize self-start">
                {String(tracking.status).replace(/_/g, " ")}
              </span>
            </div>

            {/* Milestone Progress Bar */}
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              {["Confirmed", "Packing", "In Transit", "Delivered"].map((label, idx) => (
                <div key={label} className="space-y-1.5">
                  <div
                    className={`h-2 rounded-full ${idx <= stepIndex ? "bg-black" : "bg-zinc-200"}`}
                  />
                  <span className={idx <= stepIndex ? "font-bold text-black" : "text-zinc-400"}>
                    {label}
                  </span>
                </div>
              ))}
            </div>

            {tracking.trackingNumber && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-black" />
                  <span>
                    Carrier: <strong>{tracking.carrier || "Carrier"}</strong> &bull; Tracking:{" "}
                    <strong className="font-mono">{tracking.trackingNumber}</strong>
                  </span>
                </div>
                <Link
                  href={`/${orgSlug}/returns/portal`}
                  className="inline-flex items-center gap-1 font-bold text-black hover:underline"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Need an exchange or return?</span>
                </Link>
              </div>
            )}

            {/* Items & Timeline */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                  <Package className="h-3.5 w-3.5" /> Shipment Contents
                </h3>
                <div className="divide-y divide-zinc-100 text-xs">
                  {tracking.lines.map((l, i) => (
                    <div key={i} className="py-2 flex justify-between">
                      <span className="font-semibold text-black">{l.title}</span>
                      <span className="font-mono text-zinc-600">&times;{l.quantity}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" /> Activity History
                </h3>
                <div className="space-y-2 text-xs">
                  {tracking.timeline.slice(0, 5).map((ev) => (
                    <div key={ev.id} className="border-l-2 border-zinc-200 pl-3">
                      <p className="font-semibold text-black">{ev.event}</p>
                      <p className="text-[10px] text-zinc-500 font-mono">{ev.time}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function TrackOrderPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-white text-black">
          <Loader2 className="h-6 w-6 animate-spin text-black" />
        </div>
      }
    >
      <TrackingPortalInner />
    </Suspense>
  );
}
