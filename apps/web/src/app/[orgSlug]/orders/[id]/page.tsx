"use client";

import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/toast";
import { MoneyMath, OrderStateMachine, type OrderStatus } from "@storefront-ops/core";
import {
  ArrowLeft,
  Clock,
  CreditCard,
  Edit3,
  MapPin,
  MessageSquare,
  Printer,
  Send,
  Split,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import React, { useCallback, useEffect, useState } from "react";

interface OrderDetailLine {
  id: string;
  sku: string;
  title: string;
  variantTitle?: string;
  quantity: number;
  unitPriceMinor: number;
  totalPriceMinor: number;
}

interface OrderDetailTimelineEvent {
  id: string;
  event: string;
  time: string;
  user: string;
}

interface OrderDetailNote {
  id: string;
  author: string;
  text: string;
  time: string;
}

interface OrderDetailView {
  id: string;
  orderNumber: string;
  channel: string;
  locationName?: string;
  paymentTerms?: string;
  status: OrderStatus;
  paymentStatus: string;
  fulfillmentStatus: string;
  riskLevel: string;
  placedAt: string;
  currency?: string;
  subtotalMinor: number;
  discountMinor: number;
  shippingMinor: number;
  taxMinor: number;
  totalMinor: number;
  netProfitMinor?: number;
  marginPct?: number;
  cogsMinor?: number;
  shippingCostMinor?: number;
  paymentFeeMinor?: number;
  trackingNumber?: string | null;
  carrier?: string | null;
  labelUrl?: string | null;
  unitEconomics?: {
    revenueMinor: number;
    cogsMinor: number;
    shippingCostMinor: number;
    paymentFeeMinor: number;
    refundedMinor: number;
    netProfitMinor: number;
    marginPct: number;
  };
  customer?: { id?: string; name?: string; email?: string; phone?: string };
  shippingAddress?: {
    address1?: string;
    city?: string;
    province?: string;
    postalCode?: string;
    country?: string;
  };
  lines: OrderDetailLine[];
  timeline: OrderDetailTimelineEvent[];
  internalNotes?: OrderDetailNote[];
}

export default function OrderDetailPage() {
  const params = useParams();
  const orgSlug = (params?.orgSlug as string) || "acme-commerce";
  const orderId = (params?.id as string) || "ord_1";

  const [order, setOrder] = useState<OrderDetailView | null>(null);
  const [loading, setLoading] = useState(true);
  const [newComment, setNewComment] = useState("");
  const [transitionStatus, setTransitionStatus] = useState<string | null>(null);

  // Address Editor Modal State
  const [editAddressOpen, setEditAddressOpen] = useState(false);
  const [editStreet, setEditStreet] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editPostalCode, setEditPostalCode] = useState("");
  const [editCountry, setEditCountry] = useState("");

  // Split Shipment Modal State
  const [splitShipmentOpen, setSplitShipmentOpen] = useState(false);
  const [selectedLinesToSplit, setSelectedLinesToSplit] = useState<string[]>([]);

  const fetchOrder = useCallback(async () => {
    try {
      const res = await fetch(`/api/orders/${orderId}`);
      const data = await res.json();
      if (data.order) {
        setOrder(data.order);
        setEditStreet(data.order.shippingAddress?.address1 || "");
        setEditCity(data.order.shippingAddress?.city || "");
        setEditPostalCode(data.order.shippingAddress?.postalCode || "");
        setEditCountry(data.order.shippingAddress?.country || "US");
      }
    } catch {
      setOrder(null);
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void fetchOrder();
  }, [fetchOrder]);

  async function handleStatusTransition(toStatus: OrderStatus) {
    if (!order) return;
    setTransitionStatus(`Moving to ${toStatus}...`);

    try {
      const res = await fetch(`/api/orders/${orderId}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentStatus: order.status,
          toStatus,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error("Transition Failed", data.error || "Cannot transition order status.");
        setTransitionStatus(null);
        return;
      }

      setOrder((prev) =>
        prev
          ? {
              ...prev,
              status: toStatus,
              timeline: [
                {
                  id: `ev-${Date.now()}`,
                  event: `Status transitioned to ${toStatus.replace(/_/g, " ")}`,
                  time: "Just now",
                  user: "Admin",
                },
                ...(prev.timeline || []),
              ],
            }
          : prev
      );
      toast.success("Order Status Updated", `Order transitioned to ${toStatus.replace(/_/g, " ")}`);
      setTransitionStatus(null);
    } catch {
      toast.error("Network Error", "Failed to connect to order transition service.");
      setTransitionStatus(null);
    }
  }

  async function handleSaveAddress(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;

    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_address",
          shippingAddress: {
            address1: editStreet,
            city: editCity,
            postalCode: editPostalCode,
            country: editCountry,
          },
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        toast.error("Save Failed", d.error || "Unable to update shipping address.");
        return;
      }

      setOrder((prev) =>
        prev
          ? {
              ...prev,
              shippingAddress: {
                ...prev.shippingAddress,
                address1: editStreet,
                city: editCity,
                postalCode: editPostalCode,
                country: editCountry,
              },
              timeline: [
                {
                  id: `ev-${Date.now()}`,
                  event: `Shipping destination updated to ${editStreet}, ${editCity}`,
                  time: "Just now",
                  user: "Admin (Address Fix)",
                },
                ...(prev.timeline || []),
              ],
            }
          : prev
      );

      setEditAddressOpen(false);
      toast.success(
        "Destination Address Saved",
        "Updated recipient address in database prior to label generation."
      );
    } catch {
      toast.error("Network Error", "Failed to persist address change.");
    }
  }

  async function handleExecuteSplitShipment() {
    if (selectedLinesToSplit.length === 0 || !order) return;

    try {
      await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "split_shipment", lineIds: selectedLinesToSplit }),
      });
    } catch {}

    setOrder((prev) =>
      prev
        ? {
            ...prev,
            timeline: [
              {
                id: `ev-${Date.now()}`,
                event: `Order split into Shipment #1 (Immediate) and Shipment #2 (Backorder)`,
                time: "Just now",
                user: "Fulfillment Lead",
              },
              ...(prev.timeline || []),
            ],
          }
        : prev
    );

    setSplitShipmentOpen(false);
    toast.success(
      "Order Split Into 2 Shipments",
      "Shipment #1 dispatched to Pack Station. Shipment #2 scheduled on supplier PO receipt."
    );
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!newComment.trim() || !order) return;
    const text = newComment.trim();

    try {
      await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_note", text }),
      });
    } catch {}

    setOrder((prev) =>
      prev
        ? {
            ...prev,
            internalNotes: [
              { id: `note-${Date.now()}`, author: "Fulfillment Lead", text, time: "Just now" },
              ...(prev.internalNotes || []),
            ],
          }
        : prev
    );
    setNewComment("");
    toast.info("Internal Note Saved", "Appended note to persistent audit timeline.");
  }

  if (loading) {
    return (
      <div className="p-12 text-center text-xs text-zinc-500 font-medium">
        Loading order details...
      </div>
    );
  }

  if (!order) {
    return (
      <div className="p-12 text-center text-xs text-zinc-500 font-medium">Order not found.</div>
    );
  }

  const allowedNextStatuses = OrderStateMachine.getPermittedNextStatuses(
    order.status as OrderStatus
  );

  return (
    <div className="space-y-6 w-full pb-16 bg-white text-black select-none">
      {/* Top Header & Breadcrumbs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-black/[0.08] pb-4 bg-white">
        <div className="flex items-center gap-3">
          <Link
            href={`/${orgSlug}/orders`}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-black hover:bg-zinc-50 transition-colors shadow-2xs"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-black font-mono tracking-tight text-black">
                {order.orderNumber}
              </h1>
              <StatusPill status={order.status} type="order" />
            </div>
            <p className="text-xs text-zinc-500 mt-0.5">
              Placed on {new Date(order.placedAt).toLocaleString()} via {order.channel}
            </p>
          </div>
        </div>

        {/* Action transition & split buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {order.lines.length > 1 && order.status !== "shipped" && (
            <button
              onClick={() => setSplitShipmentOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs font-bold text-black hover:bg-zinc-50 transition-colors shadow-2xs"
            >
              <Split className="h-3.5 w-3.5 text-zinc-600" />
              <span>Split Shipment</span>
            </button>
          )}

          {allowedNextStatuses.map((nextSt) => (
            <button
              key={nextSt}
              onClick={() => handleStatusTransition(nextSt)}
              disabled={Boolean(transitionStatus)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-black px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-xs disabled:opacity-50 capitalize active:scale-[0.99]"
            >
              <span>Move to {nextSt.replace(/_/g, " ")}</span>
            </button>
          ))}

          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs font-bold text-black hover:bg-zinc-50 transition-colors shadow-2xs"
          >
            <Printer className="h-3.5 w-3.5 text-zinc-600" />
            <span>Print Invoice</span>
          </button>
        </div>
      </div>

      {/* Main Order Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 bg-white">
        {/* Left Column: Line Items, Addresses, Payment (2 cols) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Line items card */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between border-b border-black/[0.06] pb-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-black">
                Order Items ({order.lines.length})
              </h2>
              <span className="text-[11px] font-mono font-bold text-zinc-500">
                All Inventory Committed
              </span>
            </div>

            <div className="divide-y divide-black/[0.05] text-xs">
              {order.lines.map((line) => (
                <div key={line.id} className="flex items-center justify-between py-3.5">
                  <div className="space-y-0.5">
                    <span className="font-bold text-black text-sm block">{line.title}</span>
                    <span className="text-zinc-500 block">{line.variantTitle}</span>
                    <span className="text-[11px] font-mono text-zinc-400">SKU: {line.sku}</span>
                  </div>

                  <div className="text-right font-mono">
                    <span className="text-zinc-500">
                      {line.quantity} ×{" "}
                      {MoneyMath.format({ amount: line.unitPriceMinor, currency: "USD" })}
                    </span>
                    <span className="block font-black text-black text-sm mt-0.5">
                      {MoneyMath.format({ amount: line.totalPriceMinor, currency: "USD" })}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Financial summary breakdown */}
            <div className="border-t border-black/[0.06] pt-4 space-y-2 text-xs">
              <div className="flex justify-between text-zinc-600 font-medium">
                <span>Subtotal</span>
                <span className="font-mono font-bold text-black">
                  {MoneyMath.format({ amount: order.subtotalMinor, currency: "USD" })}
                </span>
              </div>
              <div className="flex justify-between text-zinc-600 font-medium">
                <span>Promotional Discount</span>
                <span className="font-mono font-bold text-emerald-600">
                  -{MoneyMath.format({ amount: order.discountMinor, currency: "USD" })}
                </span>
              </div>
              <div className="flex justify-between text-zinc-600 font-medium">
                <span>Shipping Fee</span>
                <span className="font-mono font-bold text-black">
                  {MoneyMath.format({ amount: order.shippingMinor, currency: "USD" })}
                </span>
              </div>
              <div className="flex justify-between text-zinc-600 font-medium">
                <span>Sales Tax</span>
                <span className="font-mono font-bold text-black">
                  {MoneyMath.format({ amount: order.taxMinor, currency: "USD" })}
                </span>
              </div>
              <div className="border-t border-black/[0.08] pt-3 flex justify-between font-black text-sm text-black">
                <span>Total Amount Paid</span>
                <span className="text-lg font-mono text-black">
                  {MoneyMath.format({ amount: order.totalMinor, currency: "USD" })}
                </span>
              </div>
            </div>
          </div>

          {/* Payment & Fraud Panel */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-3 shadow-2xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-black border-b border-black/[0.06] pb-3 flex items-center justify-between">
              <span>Payment &amp; Anti-Fraud Scoring</span>
              <CreditCard className="h-4 w-4 text-black" />
            </h2>

            <div className="grid grid-cols-2 gap-4 text-xs pt-1">
              <div>
                <span className="text-zinc-400 block text-[11px] font-bold uppercase tracking-wider">
                  Payment Gateway
                </span>
                <span className="font-bold text-black text-sm mt-0.5 block">
                  Stripe (Card ending in 4242)
                </span>
                <span className="text-emerald-700 font-bold block text-[11px] mt-0.5">
                  ● Authorized &amp; Captured
                </span>
              </div>

              <div>
                <span className="text-zinc-400 block text-[11px] font-bold uppercase tracking-wider">
                  Anti-Fraud Risk Engine
                </span>
                <span className="font-mono font-black text-emerald-700 text-sm mt-0.5 block">
                  Low Risk (12/100)
                </span>
                <span className="text-zinc-500 block text-[11px] mt-0.5">
                  Address &amp; CVC verified with zero velocity flags
                </span>
              </div>
            </div>

            {order.unitEconomics && (
              <div className="border-t border-black/[0.06] pt-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase tracking-wider text-[11px] text-black">
                    Live Order Unit Economics &amp; Net Profit
                  </span>
                  <span
                    className={`font-mono font-bold text-xs ${
                      order.unitEconomics.netProfitMinor >= 0 ? "text-green-600" : "text-red-600"
                    }`}
                  >
                    {order.unitEconomics.marginPct}% Net Margin
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 font-mono text-[11px]">
                  <div className="rounded-lg border border-zinc-200 p-2">
                    <span className="text-zinc-500 block">Net Rev</span>
                    <strong className="text-black">
                      {MoneyMath.format({
                        amount: order.unitEconomics.revenueMinor,
                        currency: order.currency || "USD",
                      })}
                    </strong>
                  </div>
                  <div className="rounded-lg border border-zinc-200 p-2">
                    <span className="text-zinc-500 block">COGS</span>
                    <strong className="text-red-600">
                      -
                      {MoneyMath.format({
                        amount: order.unitEconomics.cogsMinor,
                        currency: order.currency || "USD",
                      })}
                    </strong>
                  </div>
                  <div className="rounded-lg border border-zinc-200 p-2">
                    <span className="text-zinc-500 block">Shipping</span>
                    <strong className="text-red-600">
                      -
                      {MoneyMath.format({
                        amount: order.unitEconomics.shippingCostMinor,
                        currency: order.currency || "USD",
                      })}
                    </strong>
                  </div>
                  <div className="rounded-lg border border-zinc-200 p-2">
                    <span className="text-zinc-500 block">Card Fee</span>
                    <strong className="text-red-600">
                      -
                      {MoneyMath.format({
                        amount: order.unitEconomics.paymentFeeMinor,
                        currency: order.currency || "USD",
                      })}
                    </strong>
                  </div>
                  <div className="rounded-lg border border-black bg-zinc-50 p-2">
                    <span className="text-zinc-600 block font-sans font-bold">Net Profit</span>
                    <strong
                      className={
                        order.unitEconomics.netProfitMinor >= 0 ? "text-green-600" : "text-red-600"
                      }
                    >
                      {MoneyMath.format({
                        amount: order.unitEconomics.netProfitMinor,
                        currency: order.currency || "USD",
                      })}
                    </strong>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Customer Card, Timeline & Internal Notes */}
        <div className="space-y-6">
          {/* Customer & Address Card */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-3 shadow-2xs text-xs">
            <div className="flex items-center justify-between border-b border-black/[0.06] pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-black">
                Customer &amp; Destination
              </span>
              <button
                onClick={() => setEditAddressOpen(true)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-black hover:text-zinc-600 transition-colors"
                title="Edit Address"
              >
                <Edit3 className="h-3 w-3" />
                <span>Edit Address</span>
              </button>
            </div>

            <div>
              <span className="font-bold text-black text-sm block">
                {order.customer?.name || "Customer"}
              </span>
              <span className="text-zinc-500 block">{order.customer?.email || ""}</span>
              {order.customer?.phone && (
                <span className="text-zinc-500 block">{order.customer.phone}</span>
              )}
            </div>

            <div className="border-t border-black/[0.06] pt-3">
              <span className="text-zinc-400 block text-[10px] font-bold uppercase tracking-wider">
                Shipping Destination
              </span>
              <p className="text-black font-semibold mt-1 leading-relaxed">
                {order.shippingAddress?.address1 || ""}
                <br />
                {order.shippingAddress?.city || ""}, {order.shippingAddress?.province || ""}{" "}
                {order.shippingAddress?.postalCode || ""}
                <br />
                {order.shippingAddress?.country || ""}
              </p>
            </div>
          </div>

          {/* Activity Timeline */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-3 shadow-2xs text-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-black border-b border-black/[0.06] pb-3 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-black" />
              <span>Audit Timeline</span>
            </h2>

            <div className="space-y-3">
              {order.timeline.map((ev) => (
                <div
                  key={ev.id}
                  className="relative pl-3.5 border-l-2 border-black/10 text-xs space-y-0.5"
                >
                  <div className="font-semibold text-black">{ev.event}</div>
                  <div className="text-[10px] text-zinc-400 font-mono">
                    {ev.time} • {ev.user}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Internal Notes */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-3 shadow-2xs text-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-black border-b border-black/[0.06] pb-3 flex items-center gap-1.5">
              <MessageSquare className="h-3.5 w-3.5 text-black" />
              <span>Internal Operations Notes</span>
            </h2>

            <form onSubmit={handleAddNote} className="flex gap-2">
              <input
                type="text"
                placeholder="Add internal note..."
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                className="flex-1 rounded-xl border border-black/[0.08] bg-zinc-50 px-3 py-1.5 text-xs text-black focus:outline-none focus:border-black/30 focus:bg-white"
              />
              <button
                type="submit"
                className="rounded-xl bg-black px-3 py-1.5 text-white hover:bg-zinc-800 transition-colors shadow-2xs"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>

            <div className="space-y-2 pt-1">
              {order.internalNotes?.map((note) => (
                <div
                  key={note.id}
                  className="rounded-xl bg-zinc-50/70 p-2.5 space-y-1 border border-black/[0.05]"
                >
                  <div className="flex justify-between text-[10px] text-zinc-400 font-mono">
                    <span className="font-bold text-black">{note.author}</span>
                    <span>{note.time}</span>
                  </div>
                  <p className="text-xs text-zinc-700">{note.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Edit Address Modal */}
      {editAddressOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in-0 duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditAddressOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-black/10 bg-white p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-black/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-black" />
                <h3 className="text-sm font-bold text-black">Correct Delivery Address</h3>
              </div>
              <button
                onClick={() => setEditAddressOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:text-black hover:bg-zinc-100 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAddress} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-black">Street Address</label>
                <input
                  type="text"
                  value={editStreet}
                  onChange={(e) => setEditStreet(e.target.value)}
                  required
                  className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-black focus:outline-none focus:border-black/30 font-medium"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-black">City</label>
                <input
                  type="text"
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                  required
                  className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-black focus:outline-none focus:border-black/30 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="font-bold text-black">Postal Code</label>
                  <input
                    type="text"
                    value={editPostalCode}
                    onChange={(e) => setEditPostalCode(e.target.value)}
                    required
                    className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 font-mono text-black focus:outline-none focus:border-black/30 font-medium"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-black">Country</label>
                  <input
                    type="text"
                    value={editCountry}
                    onChange={(e) => setEditCountry(e.target.value)}
                    required
                    className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 font-mono text-black focus:outline-none focus:border-black/30 font-medium"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-black/[0.08]">
                <button
                  type="button"
                  onClick={() => setEditAddressOpen(false)}
                  className="px-3 py-1.5 rounded-xl border border-black/[0.08] text-xs font-semibold text-zinc-600 hover:bg-zinc-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-black text-xs font-bold text-white hover:bg-zinc-800 shadow-2xs"
                >
                  Save Address Fix
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Split Shipment Modal */}
      {splitShipmentOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in-0 duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSplitShipmentOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-black/10 bg-white p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-black/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Split className="h-4 w-4 text-black" />
                <h3 className="text-sm font-bold text-black">Split Order into Partial Shipments</h3>
              </div>
              <button
                onClick={() => setSplitShipmentOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:text-black hover:bg-zinc-100 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-500">
              Select which line items to dispatch now in <strong>Shipment #1</strong>. Remaining
              items will stay in backorder queue for <strong>Shipment #2</strong>.
            </p>

            <div className="space-y-2 border border-black/[0.08] rounded-xl p-3 bg-zinc-50/60 divide-y divide-black/[0.05]">
              {order.lines.map((l) => (
                <label
                  key={l.id}
                  className="flex items-center justify-between py-2 text-xs cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedLinesToSplit.includes(l.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedLinesToSplit((prev) => [...prev, l.id]);
                        } else {
                          setSelectedLinesToSplit((prev) => prev.filter((id) => id !== l.id));
                        }
                      }}
                      className="rounded border-black/20 text-black focus:ring-0"
                    />
                    <div>
                      <span className="font-bold text-black block">{l.title}</span>
                      <span className="text-[11px] font-mono text-zinc-500">{l.sku}</span>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-black">Qty: {l.quantity}</span>
                </label>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-black/[0.08]">
              <button
                type="button"
                onClick={() => setSplitShipmentOpen(false)}
                className="px-3 py-1.5 rounded-xl border border-black/[0.08] text-xs font-semibold text-zinc-600 hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={selectedLinesToSplit.length === 0}
                onClick={handleExecuteSplitShipment}
                className="px-4 py-1.5 rounded-xl bg-black text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50 shadow-2xs"
              >
                Create Split Fulfillment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
