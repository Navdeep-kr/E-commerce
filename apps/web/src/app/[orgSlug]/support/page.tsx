"use client";

import { SupportService, type SupportTicket } from "@storefront-ops/core";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  DollarSign,
  ExternalLink,
  Mail,
  Package,
  Receipt,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  User,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

interface TicketItem extends SupportTicket {
  slaUrgency: "ok" | "warning" | "breached";
  minutesRemaining: number;
}

interface SupportOrder {
  orderNumber: string;
  status: "confirmed" | "processing" | "shipped" | "delivered" | "cancelled";
  carrier: string;
  trackingNumber: string;
  totalMinor: number;
  refundedMinor: number;
  customerName: string;
  customerEmail: string;
  customerSpend: string;
  customerOrdersCount: number;
  customerBadge: string;
  items: { sku: string; title: string; qty: number; unitPriceMinor: number }[];
}

interface ThreadMessage {
  id: string;
  author: string;
  role: "customer" | "agent" | "system";
  content: string;
  timestamp: string;
}

const INITIAL_ORDERS: Record<string, SupportOrder> = {
  "ORD-10892": {
    orderNumber: "ORD-10892",
    status: "shipped",
    carrier: "USPS Priority",
    trackingNumber: "94001118995648123901",
    totalMinor: 14200,
    refundedMinor: 0,
    customerName: "Alex Mercer",
    customerEmail: "alex.mercer@example.com",
    customerSpend: "$1,680.00",
    customerOrdersCount: 14,
    customerBadge: "Champion RFM (Top 5%)",
    items: [
      {
        sku: "HOODIE-BLK-M",
        title: "Heavyweight Fleece Hoodie (Black / M)",
        qty: 1,
        unitPriceMinor: 8200,
      },
      { sku: "TEE-WHT-L", title: "Classic Cotton Tee (White / L)", qty: 2, unitPriceMinor: 3000 },
    ],
  },
  "ORD-10893": {
    orderNumber: "ORD-10893",
    status: "delivered",
    carrier: "FedEx Express",
    trackingNumber: "781298492019",
    totalMinor: 8900,
    refundedMinor: 0,
    customerName: "Brianna Hayes",
    customerEmail: "brianna.hayes@example.com",
    customerSpend: "$450.00",
    customerOrdersCount: 3,
    customerBadge: "Loyal Repeat Customer",
    items: [
      {
        sku: "HOODIE-BLK-S",
        title: "Heavyweight Fleece Hoodie (Black / S)",
        qty: 1,
        unitPriceMinor: 8900,
      },
    ],
  },
  "ORD-10894": {
    orderNumber: "ORD-10894",
    status: "processing",
    carrier: "UPS Ground",
    trackingNumber: "1Z9999999999999999",
    totalMinor: 21000,
    refundedMinor: 0,
    customerName: "Carlos Rivera",
    customerEmail: "carlos.r@example.com",
    customerSpend: "$210.00",
    customerOrdersCount: 1,
    customerBadge: "New Customer (1st Order)",
    items: [
      {
        sku: "JACKET-DWN-L",
        title: "Down Puffer Jacket (Charcoal / L)",
        qty: 1,
        unitPriceMinor: 17500,
      },
      { sku: "CAP-NAVY-OS", title: "Signature Logo Cap (Navy / OS)", qty: 1, unitPriceMinor: 3500 },
    ],
  },
};

const INITIAL_THREADS: Record<string, ThreadMessage[]> = {
  "tkt-401": [
    {
      id: "m-1",
      author: "Alex Mercer",
      role: "customer",
      content:
        "Hello, I noticed my order has been marked as shipped, but I live in an apartment building with a locked security gate. Can you confirm if USPS has the gate code or access details? Thank you!",
      timestamp: "1 hour ago",
    },
  ],
  "tkt-402": [
    {
      id: "m-2",
      author: "Brianna Hayes",
      role: "customer",
      content:
        "Hi there! I just received my package, but the hoodie is a size Small instead of Medium. Could I get an exchange label to swap it?",
      timestamp: "35 mins ago",
    },
  ],
  "tkt-403": [
    {
      id: "m-3",
      author: "Carlos Rivera",
      role: "customer",
      content:
        "Urgent help needed! I accidentally left my old apartment number on the shipping address. The order is still processing, can you please cancel it or hold it before it ships?",
      timestamp: "10 mins ago",
    },
  ],
};

const DEFAULT_TICKETS: TicketItem[] = [
  {
    id: "tkt-401",
    ticketNumber: "TICK-1049",
    customerId: "cust-101",
    customerName: "Alex Mercer",
    customerEmail: "alex.mercer@example.com",
    orderNumber: "ORD-10892",
    subject: "Where is my order? Need delivery confirmation for apartment gate",
    priority: "high",
    status: "open",
    channel: "email",
    createdAt: new Date().toISOString(),
    firstResponseDueIso: new Date(Date.now() + 150 * 60000).toISOString(),
    slaUrgency: "ok",
    minutesRemaining: 150,
  },
  {
    id: "tkt-402",
    ticketNumber: "TICK-1050",
    customerId: "cust-102",
    customerName: "Brianna Hayes",
    customerEmail: "brianna.hayes@example.com",
    orderNumber: "ORD-10893",
    subject: "Wrong size received, need to exchange for a Medium",
    priority: "medium",
    status: "open",
    channel: "chat",
    createdAt: new Date().toISOString(),
    firstResponseDueIso: new Date(Date.now() + 680 * 60000).toISOString(),
    slaUrgency: "ok",
    minutesRemaining: 680,
  },
  {
    id: "tkt-403",
    ticketNumber: "TICK-1045",
    customerId: "cust-103",
    customerName: "Carlos Rivera",
    customerEmail: "carlos.r@example.com",
    orderNumber: "ORD-10894",
    subject: "Urgent: Address was entered incorrectly before shipment",
    priority: "urgent",
    status: "open",
    channel: "sms",
    createdAt: new Date().toISOString(),
    firstResponseDueIso: new Date(Date.now() + 10 * 60000).toISOString(),
    slaUrgency: "warning",
    minutesRemaining: 10,
  },
];

export default function SupportInboxPage() {
  const params = useParams();
  const orgSlug = (params?.orgSlug as string) || "acme-commerce";

  const [tickets] = useState<TicketItem[]>(DEFAULT_TICKETS);
  const [selectedTicketId, setSelectedTicketId] = useState<string>("tkt-401");
  const [activeChannelFilter, setActiveChannelFilter] = useState<string>("all");
  const [replyText, setReplyText] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Dynamic Orders & Threads State
  const [orders, setOrders] = useState<Record<string, SupportOrder>>(INITIAL_ORDERS);
  const [threads, setThreads] = useState<Record<string, ThreadMessage[]>>(INITIAL_THREADS);

  // Refund Modal State
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [refundType, setRefundType] = useState<"full" | "partial">("full");
  const [customRefundAmount, setCustomRefundAmount] = useState("25.00");
  const [refundReason, setRefundReason] = useState("Damaged item on arrival");
  const [restockOnRefund, setRestockOnRefund] = useState(false);
  const [isProcessingRefund, setIsProcessingRefund] = useState(false);

  // Cancel & Restock Modal State
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [isProcessingCancel, setIsProcessingCancel] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const selectedTicket =
    tickets.find((t) => t.id === selectedTicketId) || tickets[0] || DEFAULT_TICKETS[0];
  const activeOrder =
    (selectedTicket?.orderNumber ? orders[selectedTicket.orderNumber] : null) ||
    orders["ORD-10892"];
  const currentMessages = threads[selectedTicket.id] || [];

  const handleApplyMacro = (macroType: "tracking" | "refund" | "return") => {
    if (!selectedTicket) return;

    let template = "";
    const variables: Record<string, string | number> = {
      customer_name: selectedTicket?.customerName || "Alex Mercer",
      order_number: selectedTicket?.orderNumber || "ORD-10892",
    };

    if (macroType === "tracking") {
      template =
        "Hi {{customer_name}},\n\nYour order {{order_number}} is in transit via {{carrier}} with tracking number {{tracking_number}}.\nYou can track delivery updates here: https://track.example.com/{{tracking_number}}.\n\nPlease let us know if we can assist further!";
      variables.carrier = activeOrder.carrier;
      variables.tracking_number = activeOrder.trackingNumber;
    } else if (macroType === "refund") {
      template =
        "Hi {{customer_name}},\n\nWe have issued a full refund of {{refund_amount}} for order {{order_number}} to your original payment method. Please allow 2-3 business days for your banking institution to post the credit.";
      variables.refund_amount = `$${(activeOrder.totalMinor / 100).toFixed(2)}`;
    } else {
      template =
        "Hi {{customer_name}},\n\nWe have generated your prepaid return label for order {{order_number}}.\nYou can access your label and packing slip here: https://returns.example.com/rma/{{order_number}}.\n\nOnce dropped off with USPS, your refund or replacement will process automatically.";
    }

    const interpolated = SupportService.interpolateMacro(template, variables);
    setReplyText(interpolated);
    showToast(`Inserted macro: ${macroType.toUpperCase()}`);
  };

  const handleSendReply = () => {
    if (!replyText.trim()) return;

    const newMessage: ThreadMessage = {
      id: `msg-${Date.now()}`,
      author: isInternalNote ? "Staff Internal Note" : "Support Specialist (You)",
      role: isInternalNote ? "system" : "agent",
      content: replyText,
      timestamp: "Just now",
    };

    setThreads((prev) => ({
      ...prev,
      [selectedTicket.id]: [...(prev[selectedTicket.id] || []), newMessage],
    }));

    showToast(
      isInternalNote ? "Internal note appended to thread." : "Public reply sent to customer!"
    );
    setReplyText("");
  };

  const handleResendTracking = () => {
    const newMessage: ThreadMessage = {
      id: `msg-${Date.now()}`,
      author: "Automated Carrier Service",
      role: "system",
      content: `Dispatched carrier tracking update (${activeOrder.carrier} #${activeOrder.trackingNumber}) to customer email: ${activeOrder.customerEmail}. Delivery tracking link: https://track.example.com/${activeOrder.trackingNumber}`,
      timestamp: "Just now",
    };

    setThreads((prev) => ({
      ...prev,
      [selectedTicket.id]: [...(prev[selectedTicket.id] || []), newMessage],
    }));

    showToast(`Tracking notification resent to ${activeOrder.customerEmail}!`);
  };

  const handleConfirmRefund = async () => {
    setIsProcessingRefund(true);
    try {
      const refundCents =
        refundType === "full"
          ? activeOrder.totalMinor - activeOrder.refundedMinor
          : Math.min(
              Math.round(parseFloat(customRefundAmount || "0") * 100),
              activeOrder.totalMinor - activeOrder.refundedMinor
            );

      if (refundCents <= 0) {
        showToast("Invalid refund amount.");
        setIsProcessingRefund(false);
        return;
      }

      // Restock inventory if toggled
      if (restockOnRefund) {
        for (const item of activeOrder.items) {
          await fetch("/api/inventory/adjust", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sku: item.sku,
              quantityDelta: item.qty,
              reason: "return",
              referenceType: "order",
              referenceId: activeOrder.orderNumber,
              notes: `Customer refund restock: ${refundReason}`,
            }),
          });
        }
      }

      // Update order in state
      setOrders((prev) => ({
        ...prev,
        [activeOrder.orderNumber]: {
          ...activeOrder,
          refundedMinor: (activeOrder.refundedMinor || 0) + refundCents,
        },
      }));

      const refundMsgContent = `Issued $${(refundCents / 100).toFixed(2)} refund via Stripe. Reason: ${refundReason}.${
        restockOnRefund ? " Restocked order items back to warehouse available inventory." : ""
      }`;

      await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "refund",
          ticketId: selectedTicket.id,
          content: refundMsgContent,
          orderNumber: activeOrder.orderNumber,
          amountMinor: refundCents,
        }),
      });

      // Append system message to thread
      const newMessage: ThreadMessage = {
        id: `msg-${Date.now()}`,
        author: "Stripe Payments Engine",
        role: "system",
        content: refundMsgContent,
        timestamp: "Just now",
      };

      setThreads((prev) => ({
        ...prev,
        [selectedTicket.id]: [...(prev[selectedTicket.id] || []), newMessage],
      }));

      showToast(`Refund of $${(refundCents / 100).toFixed(2)} processed via Stripe!`);
      setShowRefundModal(false);
    } catch (err) {
      console.error("Error processing refund:", err);
      showToast("Error processing refund via Stripe.");
    } finally {
      setIsProcessingRefund(false);
    }
  };

  const handleConfirmCancelAndRestock = async () => {
    setIsProcessingCancel(true);
    try {
      // Restock all items in order
      for (const item of activeOrder.items) {
        await fetch("/api/inventory/adjust", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sku: item.sku,
            quantityDelta: item.qty,
            reason: "return",
            referenceType: "order",
            referenceId: activeOrder.orderNumber,
            notes: `Support cancellation: Restocked item prior to fulfillment`,
          }),
        });
      }

      // Update order status in state
      setOrders((prev) => ({
        ...prev,
        [activeOrder.orderNumber]: {
          ...activeOrder,
          status: "cancelled",
        },
      }));

      // Append system audit message
      const newMessage: ThreadMessage = {
        id: `msg-${Date.now()}`,
        author: "Inventory & Order Router",
        role: "system",
        content: `Order ${activeOrder.orderNumber} was cancelled by Support Specialist. ${activeOrder.items
          .map((it: { sku: string; qty: number; title: string }) => `${it.qty}x ${it.sku}`)
          .join(", ")} restocked to warehouse inventory ledger.`,
        timestamp: "Just now",
      };

      setThreads((prev) => ({
        ...prev,
        [selectedTicket.id]: [...(prev[selectedTicket.id] || []), newMessage],
      }));

      showToast(`Order ${activeOrder.orderNumber} cancelled and items restocked!`);
      setShowCancelModal(false);
    } catch (err) {
      console.error("Error cancelling order:", err);
      showToast("Error cancelling order and restocking items.");
    } finally {
      setIsProcessingCancel(false);
    }
  };

  const filteredTickets = tickets.filter((t) => {
    if (activeChannelFilter === "all") return true;
    return t.channel === activeChannelFilter;
  });

  return (
    <div className="space-y-4 bg-white text-black">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-lg bg-white border-2 border-green-500 px-4 py-3 text-sm text-green-700 shadow-xl">
          <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-green-600" />
          <span className="font-semibold text-black">{toastMessage}</span>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-zinc-200 pb-3 gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-600">
              Omnichannel Inbox
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-green-700 border border-green-300">
              Live SLA Router Active
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-black">Support Workspace</h1>
        </div>

        <div className="flex items-center gap-2">
          {["all", "email", "chat", "sms"].map((ch) => (
            <button
              key={ch}
              onClick={() => setActiveChannelFilter(ch)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold uppercase transition-colors ${
                activeChannelFilter === ch
                  ? "bg-black text-white border border-black"
                  : "bg-white text-black border border-zinc-200 hover:bg-zinc-50"
              }`}
            >
              {ch}
            </button>
          ))}
        </div>
      </div>

      {/* 3-Column Support Workspace: Tickets (3) | Conversation (5) | Order Action Sidecar (4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[75vh]">
        {/* Left Column: Tickets Queue (3 cols) */}
        <div className="lg:col-span-3 rounded-xl border border-zinc-200 bg-white shadow-sm overflow-hidden flex flex-col">
          <div className="p-3 bg-white border-b border-zinc-200 flex items-center justify-between">
            <span className="text-xs font-bold text-black uppercase tracking-wider">
              Inbox Queue
            </span>
            <span className="rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-[11px] text-black font-mono font-bold">
              {filteredTickets.length} open
            </span>
          </div>

          <div className="divide-y divide-zinc-100 overflow-y-auto flex-1">
            {filteredTickets.map((tkt) => {
              const isSelected = tkt.id === selectedTicketId;
              return (
                <div
                  key={tkt.id}
                  onClick={() => setSelectedTicketId(tkt.id)}
                  className={`p-3.5 cursor-pointer transition-colors space-y-1.5 border-l-4 ${
                    isSelected ? "bg-zinc-50 border-black" : "border-transparent hover:bg-zinc-50"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-black">{tkt.ticketNumber}</span>
                    {tkt.slaUrgency === "warning" ? (
                      <span className="flex items-center gap-1 rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-orange-600 border border-orange-300">
                        <Clock className="h-3 w-3 text-orange-600" />
                        {tkt.minutesRemaining}m SLA
                      </span>
                    ) : tkt.slaUrgency === "breached" ? (
                      <span className="flex items-center gap-1 rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-red-600 border border-red-300">
                        <AlertTriangle className="h-3 w-3 text-red-600" />
                        Breached SLA
                      </span>
                    ) : (
                      <span className="rounded bg-white border border-zinc-200 px-1.5 py-0.5 text-[10px] text-black uppercase font-mono font-bold">
                        {tkt.priority}
                      </span>
                    )}
                  </div>

                  <p className="font-bold text-sm text-black truncate">{tkt.customerName}</p>
                  <p className="text-xs text-zinc-600 line-clamp-2">{tkt.subject}</p>

                  <div className="flex items-center gap-2 pt-1 text-[11px] text-zinc-500 font-medium">
                    <span className="capitalize">{tkt.channel}</span>
                    <span>&bull;</span>
                    <span className="font-mono">{tkt.orderNumber}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Center Column: Conversation Thread & Reply Box (5 cols) */}
        <div className="lg:col-span-5 rounded-xl border border-zinc-200 bg-white shadow-sm overflow-hidden flex flex-col">
          {selectedTicket ? (
            <>
              {/* Thread Header */}
              <div className="p-4 bg-white border-b border-zinc-200 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-black">
                      {selectedTicket.ticketNumber}
                    </span>
                    <span className="rounded-full bg-white border border-zinc-200 px-2 py-0.5 text-[10px] text-black font-semibold capitalize">
                      {selectedTicket.channel}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-black mt-1">{selectedTicket.subject}</h2>
                </div>
              </div>

              {/* Message Thread History */}
              <div className="p-4 space-y-3 overflow-y-auto flex-1 bg-white">
                {currentMessages.length === 0 ? (
                  <div className="p-6 text-center text-xs text-zinc-400">
                    No messages in this thread yet.
                  </div>
                ) : (
                  currentMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-xl p-3.5 space-y-1.5 border text-xs shadow-xs ${
                        msg.role === "customer"
                          ? "bg-white border-zinc-200"
                          : msg.role === "agent"
                            ? "bg-zinc-50 border-zinc-300"
                            : "bg-white border-orange-300"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              msg.role === "customer"
                                ? "bg-zinc-100 text-black border border-zinc-200"
                                : msg.role === "agent"
                                  ? "bg-black text-white"
                                  : "bg-white text-orange-600 border border-orange-400"
                            }`}
                          >
                            {msg.role === "customer"
                              ? "Customer"
                              : msg.role === "agent"
                                ? "Staff Reply"
                                : "Audit Event"}
                          </span>
                          <span className="font-bold text-black">{msg.author}</span>
                        </div>
                        <span className="text-[11px] text-zinc-400 font-medium">
                          {msg.timestamp}
                        </span>
                      </div>
                      <p className="text-black leading-relaxed whitespace-pre-wrap">
                        {msg.content}
                      </p>
                    </div>
                  ))
                )}
              </div>

              {/* Reply Box with Macros */}
              <div className="p-4 bg-white border-t border-zinc-200 space-y-3">
                {/* Macro Chips */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
                  <span className="text-[11px] text-orange-600 font-bold flex items-center gap-1">
                    <Sparkles className="h-3 w-3 text-orange-500" />
                    Macros:
                  </span>
                  <button
                    type="button"
                    onClick={() => handleApplyMacro("tracking")}
                    className="rounded border border-zinc-200 bg-white hover:border-black text-black px-2 py-1 text-xs font-medium transition-colors"
                  >
                    Tracking Update
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyMacro("refund")}
                    className="rounded border border-zinc-200 bg-white hover:border-green-600 text-green-700 px-2 py-1 text-xs font-medium transition-colors"
                  >
                    Issue Refund Note
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyMacro("return")}
                    className="rounded border border-zinc-200 bg-white hover:border-orange-500 text-orange-600 px-2 py-1 text-xs font-medium transition-colors"
                  >
                    Return RMA Label
                  </button>
                </div>

                {/* Mode Toggle (Public Reply vs Internal Note) */}
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setIsInternalNote(false)}
                    className={`font-bold pb-1 border-b-2 transition-colors ${
                      !isInternalNote
                        ? "border-black text-black"
                        : "border-transparent text-zinc-500 hover:text-black"
                    }`}
                  >
                    Customer Reply
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsInternalNote(true)}
                    className={`font-bold pb-1 border-b-2 transition-colors ${
                      isInternalNote
                        ? "border-orange-600 text-orange-600"
                        : "border-transparent text-zinc-500 hover:text-orange-600"
                    }`}
                  >
                    Internal Note (Staff Only)
                  </button>
                </div>

                <textarea
                  rows={4}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={
                    isInternalNote
                      ? "Write internal staff note (not visible to customer)..."
                      : "Type response to customer or insert a macro..."
                  }
                  className={`w-full rounded-lg border p-3 text-xs text-black placeholder-zinc-400 focus:outline-none transition-colors ${
                    isInternalNote
                      ? "bg-white border-2 border-orange-400 focus:border-orange-600"
                      : "bg-white border border-zinc-300 focus:border-black"
                  }`}
                />

                <div className="flex items-center justify-between">
                  <div className="text-[11px] text-zinc-500 font-medium">
                    SLA Target: First reply within 4 hours
                  </div>
                  <button
                    type="button"
                    onClick={handleSendReply}
                    className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold text-white transition-colors shadow-sm ${
                      isInternalNote
                        ? "bg-orange-600 hover:bg-orange-700"
                        : "bg-black hover:bg-zinc-800"
                    }`}
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{isInternalNote ? "Save Internal Note" : "Send Reply"}</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-zinc-500 text-xs font-medium">
              No ticket selected
            </div>
          )}
        </div>

        {/* Right Column: ORDER ACTION SIDECAR (4 cols) */}
        <div className="lg:col-span-4 rounded-xl border border-zinc-200 bg-white shadow-sm p-5 space-y-5 overflow-y-auto">
          {/* Customer 360 Capsule */}
          <div>
            <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-black flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-black" />
                Customer Profile
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-green-700 border border-green-300">
                {activeOrder.customerBadge}
              </span>
            </div>
            <div className="mt-3 text-xs space-y-1">
              <p className="font-bold text-sm text-black">{activeOrder.customerName}</p>
              <p className="text-zinc-600 font-medium">{activeOrder.customerEmail}</p>
              <div className="pt-2 flex justify-between text-zinc-800 font-medium">
                <span>Lifetime Value:</span>
                <span className="font-mono font-bold text-green-600">
                  {activeOrder.customerSpend} ({activeOrder.customerOrdersCount} orders)
                </span>
              </div>
            </div>
          </div>

          {/* Active Order Card */}
          <div className="rounded-xl border border-zinc-200 bg-white shadow-sm p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-xs text-black">
                {activeOrder.orderNumber}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase border ${
                  activeOrder.status === "delivered"
                    ? "bg-white text-emerald-700 border-emerald-500"
                    : activeOrder.status === "shipped"
                      ? "bg-white text-blue-700 border-blue-400"
                      : activeOrder.status === "processing"
                        ? "bg-white text-orange-600 border-orange-400"
                        : activeOrder.status === "cancelled"
                          ? "bg-white text-red-600 border-red-500"
                          : "bg-white text-zinc-600 border-zinc-300"
                }`}
              >
                {activeOrder.status}
              </span>
            </div>

            <div className="text-xs space-y-1 border-y border-zinc-100 py-2">
              <p className="text-zinc-600 font-medium">
                Carrier:{" "}
                <span className="font-semibold text-black">
                  {activeOrder.carrier} ({activeOrder.trackingNumber.slice(0, 12)}...)
                </span>
              </p>
              <div className="flex items-center justify-between">
                <span className="text-zinc-600 font-medium">Order Total:</span>
                <span className="font-mono font-bold text-black">
                  ${(activeOrder.totalMinor / 100).toFixed(2)}
                </span>
              </div>
              {activeOrder.refundedMinor > 0 && (
                <div className="flex items-center justify-between text-red-600">
                  <span className="font-medium">Refunded to Date:</span>
                  <span className="font-mono font-bold">
                    -${(activeOrder.refundedMinor / 100).toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            <div className="text-xs space-y-1">
              <span className="text-[11px] text-zinc-500 uppercase font-bold">Line Items:</span>
              {activeOrder.items.map((it: { sku: string; qty: number; title: string }) => (
                <p key={it.sku} className="text-black truncate font-medium">
                  &bull; {it.qty}x {it.title}
                </p>
              ))}
            </div>
          </div>

          {/* 1-Click Order Actions */}
          <div className="space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-black">
              In-Inbox Order Actions
            </span>

            {/* Resend Tracking Email */}
            <button
              type="button"
              onClick={handleResendTracking}
              className="w-full flex items-center justify-between rounded-lg border border-zinc-200 bg-white p-2.5 text-xs text-black hover:border-black hover:bg-zinc-50 transition-colors shadow-xs font-medium"
            >
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-blue-600 flex-shrink-0" />
                <span>Resend Tracking Notification</span>
              </div>
              <span className="text-[10px] text-zinc-500 font-bold font-mono">Email &rarr;</span>
            </button>

            {/* Issue Refund Modal trigger */}
            <button
              type="button"
              onClick={() => {
                setRefundType("full");
                setCustomRefundAmount(
                  ((activeOrder.totalMinor - (activeOrder.refundedMinor || 0)) / 100).toFixed(2)
                );
                setShowRefundModal(true);
              }}
              disabled={activeOrder.totalMinor <= (activeOrder.refundedMinor || 0)}
              className="w-full flex items-center justify-between rounded-lg border border-emerald-300 bg-white p-2.5 text-xs text-emerald-800 hover:border-emerald-600 hover:bg-emerald-50/50 transition-colors shadow-xs font-bold disabled:opacity-50"
            >
              <div className="flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-emerald-600 flex-shrink-0" />
                <span>Issue Refund (Full / Partial)</span>
              </div>
              <span className="font-mono text-emerald-700 font-bold">
                ${((activeOrder.totalMinor - (activeOrder.refundedMinor || 0)) / 100).toFixed(2)}
              </span>
            </button>

            {/* Cancel & Restock (Unfulfilled orders) */}
            {activeOrder.status === "processing" || activeOrder.status === "confirmed" ? (
              <button
                type="button"
                onClick={() => setShowCancelModal(true)}
                className="w-full flex items-center justify-between rounded-lg border border-red-300 bg-white p-2.5 text-xs text-red-700 hover:border-red-600 hover:bg-red-50/50 transition-colors shadow-xs font-bold"
              >
                <div className="flex items-center gap-2">
                  <Ban className="h-4 w-4 text-red-600 flex-shrink-0" />
                  <span>Cancel Order & Restock Inventory</span>
                </div>
                <span className="text-[10px] text-red-600 font-bold">1-Click</span>
              </button>
            ) : activeOrder.status === "cancelled" ? (
              <div className="w-full flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 text-xs text-zinc-500 font-medium">
                <span className="flex items-center gap-2">
                  <Ban className="h-4 w-4 text-zinc-400" />
                  <span>Order Cancelled & Restocked</span>
                </span>
                <span className="text-[10px] text-zinc-400 font-bold font-mono">Resolved</span>
              </div>
            ) : null}

            {/* Copy Tracking URL */}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(
                  `https://track.example.com/${activeOrder.trackingNumber}`
                );
                showToast(`Copied tracking link for ${activeOrder.orderNumber} to clipboard!`);
              }}
              className="w-full flex items-center justify-between rounded-lg border border-zinc-200 bg-white p-2.5 text-xs text-black hover:border-black hover:bg-zinc-50 transition-colors shadow-xs font-medium"
            >
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-black flex-shrink-0" />
                <span>Copy Carrier Tracking Link</span>
              </div>
              <ExternalLink className="h-3.5 w-3.5 text-zinc-500" />
            </button>

            {/* Return RMA Link */}
            <Link
              href={`/${orgSlug}/returns`}
              className="w-full flex items-center justify-between rounded-lg border border-zinc-200 bg-white p-2.5 text-xs text-black hover:border-black hover:bg-zinc-50 transition-colors shadow-xs font-medium"
            >
              <div className="flex items-center gap-2">
                <RotateCcw className="h-4 w-4 text-orange-600 flex-shrink-0" />
                <span>Open Return RMA Portal</span>
              </div>
              <span className="text-[10px] text-zinc-500 font-bold font-mono">RMA &rarr;</span>
            </Link>

            {/* Order Details Drawer Link */}
            <Link
              href={`/${orgSlug}/orders/${activeOrder.orderNumber}`}
              className="w-full flex items-center justify-between rounded-lg border border-zinc-200 bg-white p-2.5 text-xs text-black hover:border-black hover:bg-zinc-50 transition-colors shadow-xs font-medium"
            >
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-black flex-shrink-0" />
                <span>Open Full Order Editor</span>
              </div>
              <span className="text-[10px] text-zinc-500 font-bold font-mono">Details &rarr;</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Modal 1: Issue Refund Modal */}
      {showRefundModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl space-y-4 text-black">
            <div className="flex items-start justify-between border-b border-zinc-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl bg-emerald-50 p-2 border border-emerald-200 text-emerald-700">
                  <Receipt className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-black">Issue Stripe Refund & Credit</h3>
                  <p className="text-xs text-zinc-600 font-medium">
                    Order {activeOrder.orderNumber} &bull; Customer {activeOrder.customerName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRefundModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:text-black hover:bg-zinc-100 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-black uppercase mb-1.5">
                  Refund Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRefundType("full")}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      refundType === "full"
                        ? "border-emerald-600 bg-emerald-50/50 text-emerald-950 font-bold"
                        : "border-zinc-200 bg-white text-zinc-700"
                    }`}
                  >
                    <p className="font-bold text-xs">Full Refund</p>
                    <p className="text-[11px] font-mono text-emerald-700 mt-0.5">
                      $
                      {((activeOrder.totalMinor - (activeOrder.refundedMinor || 0)) / 100).toFixed(
                        2
                      )}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRefundType("partial")}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      refundType === "partial"
                        ? "border-emerald-600 bg-emerald-50/50 text-emerald-950 font-bold"
                        : "border-zinc-200 bg-white text-zinc-700"
                    }`}
                  >
                    <p className="font-bold text-xs">Partial Custom Credit</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Custom goodwill / item amount
                    </p>
                  </button>
                </div>
              </div>

              {refundType === "partial" && (
                <div>
                  <label className="block text-[11px] font-bold text-black uppercase mb-1">
                    Refund Amount ($ USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1.00"
                    max={(
                      (activeOrder.totalMinor - (activeOrder.refundedMinor || 0)) /
                      100
                    ).toString()}
                    value={customRefundAmount}
                    onChange={(e) => setCustomRefundAmount(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-xs font-mono font-bold text-black focus:border-black focus:outline-none"
                    placeholder="25.00"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-black uppercase mb-1">
                  Reason for Refund
                </label>
                <select
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-xs font-medium text-black focus:border-black focus:outline-none"
                >
                  <option value="Damaged item on arrival">Damaged item on arrival</option>
                  <option value="Wrong size or item sent">Wrong size or item sent</option>
                  <option value="Late delivery shipping credit">
                    Late delivery shipping goodwill credit
                  </option>
                  <option value="Customer requested cancellation">
                    Customer requested cancellation
                  </option>
                  <option value="Fraudulent or unauthorized order">
                    Fraudulent or unauthorized order
                  </option>
                </select>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="restockRefund"
                  checked={restockOnRefund}
                  onChange={(e) => setRestockOnRefund(e.target.checked)}
                  className="rounded border-zinc-300 text-black focus:ring-0"
                />
                <label
                  htmlFor="restockRefund"
                  className="text-xs text-black font-medium cursor-pointer"
                >
                  Restock line items back to available warehouse inventory ledger
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-3">
              <button
                type="button"
                onClick={() => setShowRefundModal(false)}
                disabled={isProcessingRefund}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-black hover:bg-zinc-100 transition-colors shadow-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRefund}
                disabled={isProcessingRefund}
                className="flex items-center gap-1.5 rounded-lg bg-black px-4 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm disabled:opacity-50"
              >
                {isProcessingRefund ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-white" />
                    <span>Processing Stripe Refund...</span>
                  </>
                ) : (
                  <>
                    <DollarSign className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Confirm & Process Refund</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Cancel & Restock Modal */}
      {showCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl space-y-4 text-black">
            <div className="flex items-start justify-between border-b border-zinc-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl bg-red-50 p-2 border border-red-200 text-red-600">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-black">Cancel Order & Restock</h3>
                  <p className="text-xs text-zinc-600 font-medium">
                    Order {activeOrder.orderNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:text-black hover:bg-zinc-100 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-zinc-700 leading-relaxed font-medium">
                Are you sure you want to cancel order{" "}
                <strong className="text-black font-mono">{activeOrder.orderNumber}</strong>? This
                order will be removed from the fulfillment queue and the following items will be
                immediately returned to warehouse stock:
              </p>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 space-y-1.5 font-mono text-xs">
                {activeOrder.items.map((it: { sku: string; qty: number; title: string }) => (
                  <div key={it.sku} className="flex justify-between items-center text-black">
                    <span>
                      {it.qty}x {it.sku}
                    </span>
                    <span className="text-emerald-700 font-bold">+{it.qty} to Stock</span>
                  </div>
                ))}
              </div>

              <p className="text-[11px] text-zinc-500">
                Ledger destination:{" "}
                <strong className="text-black">
                  Central Inventory Warehouse (/api/inventory/adjust)
                </strong>
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-3">
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                disabled={isProcessingCancel}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-black hover:bg-zinc-100 transition-colors shadow-xs"
              >
                Keep Order Active
              </button>
              <button
                type="button"
                onClick={handleConfirmCancelAndRestock}
                disabled={isProcessingCancel}
                className="flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-red-700 transition-colors shadow-sm disabled:opacity-50"
              >
                {isProcessingCancel ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-white" />
                    <span>Restocking Items...</span>
                  </>
                ) : (
                  <>
                    <Ban className="h-3.5 w-3.5 text-white" />
                    <span>Confirm Cancellation</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
