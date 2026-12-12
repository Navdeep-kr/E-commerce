"use client";

import { StatusPill } from "@/components/ui/status-pill";
import type { InventoryRowDto, OrderSummaryDto } from "@/lib/types/api";
import { MoneyMath } from "@storefront-ops/core";
import {
  ArrowRight,
  BarChart3,
  Bot,
  Boxes,
  Briefcase,
  DollarSign,
  FileText,
  Headphones,
  Kanban,
  Keyboard,
  LayoutDashboard,
  Loader2,
  Megaphone,
  Package,
  Plug,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShoppingCart,
  Truck,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useRouter } from "next/navigation";
import React, { useEffect, useMemo, useRef, useState } from "react";

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  orgSlug: string;
  onOpenShortcuts: () => void;
}

interface PaletteAction {
  id: string;
  label: string;
  description?: string;
  icon: React.ElementType;
  group:
    | "Operations"
    | "Supply & Catalog"
    | "Customers & Care"
    | "Platform & Setup"
    | "Quick Actions"
    | "Live Records";
  shortcut?: string;
  href?: string;
  action?: () => void;
  meta?: React.ReactNode;
}

export function CommandPalette({ isOpen, onClose, orgSlug, onOpenShortcuts }: CommandPaletteProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"all" | "nav" | "actions" | "live">("all");
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Live search state
  const [liveOrders, setLiveOrders] = useState<OrderSummaryDto[]>([]);
  const [liveInventory, setLiveInventory] = useState<InventoryRowDto[]>([]);
  const [isSearchingLive, setIsSearchingLive] = useState(false);

  // Focus input whenever opened
  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIndex(0);
      setActiveTab("all");
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  // Debounced live API search across orders and inventory
  useEffect(() => {
    if (!isOpen || query.trim().length < 2) {
      setLiveOrders([]);
      setLiveInventory([]);
      setIsSearchingLive(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearchingLive(true);
      try {
        const [ordersRes, invRes] = await Promise.allSettled([
          fetch(`/api/orders?query=${encodeURIComponent(query.trim())}`),
          fetch(`/api/inventory`),
        ]);

        if (ordersRes.status === "fulfilled" && ordersRes.value.ok) {
          const data = await ordersRes.value.json();
          const items = (data.items || []) as OrderSummaryDto[];
          const q = query.toLowerCase();
          const matchedOrders = items.filter(
            (o) =>
              o.orderNumber?.toLowerCase().includes(q) ||
              o.customerName?.toLowerCase().includes(q) ||
              o.customerEmail?.toLowerCase().includes(q)
          );
          setLiveOrders(matchedOrders.slice(0, 4));
        }

        if (invRes.status === "fulfilled" && invRes.value.ok) {
          const data = await invRes.value.json();
          const items = (data.items || []) as InventoryRowDto[];
          const q = query.toLowerCase();
          const matchedInv = items.filter(
            (it) =>
              it.sku?.toLowerCase().includes(q) ||
              it.title?.toLowerCase().includes(q) ||
              it.binLocation?.toLowerCase().includes(q)
          );
          setLiveInventory(matchedInv.slice(0, 4));
        }
      } catch {
        // Fallback gracefully on fetch errors
      } finally {
        setIsSearchingLive(false);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [query, isOpen]);

  // Static list of actions and navigation links
  const staticItems: PaletteAction[] = useMemo(
    () => [
      // Quick Actions
      {
        id: "qa-new-order",
        label: "Create Manual Order",
        description: "Draft custom phone or wholesale order with live stock reserve",
        icon: Plus,
        group: "Quick Actions",
        shortcut: "n",
        href: `/${orgSlug}/orders/new`,
      },
      {
        id: "qa-cycle-count",
        label: "Launch Cycle Count",
        description: "Physical warehouse count calibration & barcode scanner",
        icon: Boxes,
        group: "Quick Actions",
        href: `/${orgSlug}/inventory/cycle-count`,
      },
      {
        id: "qa-pack-station",
        label: "Open Pack Station",
        description: "High-speed 1-click batch packing and thermal shipping labels",
        icon: Truck,
        group: "Quick Actions",
        href: `/${orgSlug}/fulfillment/pack-station`,
      },
      {
        id: "qa-ai-assistant",
        label: "Ask Operations AI Copilot",
        description: "Demand forecasting, anomaly detection, policy compliance",
        icon: Bot,
        group: "Quick Actions",
        shortcut: "g a",
        href: `/${orgSlug}/assistant`,
      },
      {
        id: "qa-shortcuts",
        label: "Keyboard Shortcuts Reference",
        description: "View full cheat sheet of navigation chords and tool hotkeys",
        icon: Keyboard,
        group: "Quick Actions",
        shortcut: "?",
        action: () => {
          onClose();
          onOpenShortcuts();
        },
      },
      {
        id: "qa-api-docs",
        label: "Storefront API Specification",
        description: "OpenAPI 3.1 schema and developer documentation",
        icon: FileText,
        group: "Quick Actions",
        href: "/api/v1/openapi",
      },

      // Operations
      {
        id: "nav-today",
        label: "Today Dashboard",
        description: "Executive overview, real-time revenue, order flow, action alerts",
        icon: LayoutDashboard,
        group: "Operations",
        shortcut: "g t",
        href: `/${orgSlug}/today`,
      },
      {
        id: "nav-orders",
        label: "Orders Management",
        description: "Omnichannel order queue, fraud review, shipping status",
        icon: ShoppingCart,
        group: "Operations",
        shortcut: "g o",
        href: `/${orgSlug}/orders`,
      },
      {
        id: "nav-fulfillment",
        label: "Fulfillment & Shipping",
        description: "Batch picking, packing stations, carrier label generation",
        icon: Truck,
        group: "Operations",
        shortcut: "g f",
        href: `/${orgSlug}/fulfillment`,
      },
      {
        id: "nav-inventory",
        label: "Multi-Location Inventory",
        description: "Stock levels, bin locations, reorder points, movement ledger",
        icon: Boxes,
        group: "Operations",
        shortcut: "g i",
        href: `/${orgSlug}/inventory`,
      },

      // Supply & Catalog
      {
        id: "nav-catalog",
        label: "Products & Catalog",
        description: "SKU variants, pricing, product categories, channel sync",
        icon: Package,
        group: "Supply & Catalog",
        href: `/${orgSlug}/catalog`,
      },
      {
        id: "nav-purchasing",
        label: "Purchasing & Suppliers",
        description: "Purchase orders, inbound PO receipts, vendor directories",
        icon: Briefcase,
        group: "Supply & Catalog",
        shortcut: "g p",
        href: `/${orgSlug}/purchasing`,
      },
      {
        id: "nav-finance",
        label: "Finance & P&L",
        description: "Gross margin tracking, Stripe payouts, ledger reconciliation",
        icon: DollarSign,
        group: "Supply & Catalog",
        href: `/${orgSlug}/finance`,
      },

      // Customers & Care
      {
        id: "nav-customers",
        label: "Customer Directory",
        description: "CRM profiles, customer lifetime value, RFM segmentation",
        icon: Users,
        group: "Customers & Care",
        shortcut: "g c",
        href: `/${orgSlug}/customers`,
      },
      {
        id: "nav-support",
        label: "Customer Support Inbox",
        description: "Omnichannel tickets, SLA deadlines, AI drafted replies",
        icon: Headphones,
        group: "Customers & Care",
        shortcut: "g s",
        href: `/${orgSlug}/support`,
      },
      {
        id: "nav-returns",
        label: "Returns & RMA Portal",
        description: "Self-service return requests, return inspections, refunds",
        icon: RotateCcw,
        group: "Customers & Care",
        href: `/${orgSlug}/returns`,
      },
      {
        id: "nav-marketing",
        label: "Marketing & Campaigns",
        description: "Promotional discounts, attribution, abandoned cart campaigns",
        icon: Megaphone,
        group: "Customers & Care",
        href: `/${orgSlug}/marketing`,
      },

      // Platform & Setup
      {
        id: "nav-tasks",
        label: "Operations Tasks & Kanban",
        description: "Team task board, automated recipe execution",
        icon: Kanban,
        group: "Platform & Setup",
        shortcut: "g k",
        href: `/${orgSlug}/tasks`,
      },
      {
        id: "nav-reports",
        label: "Executive Reports & Analytics",
        description: "Sales velocity, return rates, inventory turn analysis",
        icon: BarChart3,
        group: "Platform & Setup",
        shortcut: "g r",
        href: `/${orgSlug}/reports`,
      },
      {
        id: "nav-automations",
        label: "Automations & Rules Engine",
        description: "Event-driven triggers, stockout guards, auto-tagging recipes",
        icon: Zap,
        group: "Platform & Setup",
        href: `/${orgSlug}/automations`,
      },
      {
        id: "nav-integrations",
        label: "Storefront Integrations",
        description: "Shopify, WooCommerce, Stripe, thermal printer webhooks",
        icon: Plug,
        group: "Platform & Setup",
        href: `/${orgSlug}/integrations`,
      },
      {
        id: "nav-settings",
        label: "Workspace Settings",
        description: "RBAC permissions, audit log, billing plan, API keys",
        icon: Settings,
        group: "Platform & Setup",
        href: `/${orgSlug}/settings`,
      },
    ],
    [orgSlug, onClose, onOpenShortcuts]
  );

  // Convert live items into Action objects
  const liveItems: PaletteAction[] = useMemo(() => {
    const list: PaletteAction[] = [];

    // Live Orders
    liveOrders.forEach((order) => {
      list.push({
        id: `order-${order.id || order.orderNumber}`,
        label: `Order #${order.orderNumber} — ${order.customerName}`,
        description: `${order.itemsCount || 1} items • ${MoneyMath.format({
          amount: order.totalMinor || 0,
          currency: "USD",
        })} • ${order.paymentStatus || "paid"}`,
        icon: ShoppingCart,
        group: "Live Records",
        href: `/${orgSlug}/orders/${order.id || order.orderNumber}`,
        meta: <StatusPill status={order.status || "placed"} type="order" />,
      });
    });

    // Live Inventory
    liveInventory.forEach((inv) => {
      list.push({
        id: `inv-${inv.sku}`,
        label: `${inv.sku} — ${inv.title}`,
        description: `Bin: ${inv.binLocation || "A-01"} • ${inv.available ?? 0} available (${inv.onHand ?? 0} on hand)`,
        icon: Boxes,
        group: "Live Records",
        href: `/${orgSlug}/inventory`,
        meta: <StatusPill status={inv.status || "ok"} type="stock" />,
      });
    });

    return list;
  }, [liveOrders, liveInventory, orgSlug]);

  // Filter items based on query and activeTab
  const filteredItems = useMemo(() => {
    const q = query.toLowerCase().trim();

    // Combine static and live
    let combined = [...liveItems, ...staticItems];

    // Filter by tab
    if (activeTab === "nav") {
      combined = combined.filter((i) =>
        ["Operations", "Supply & Catalog", "Customers & Care", "Platform & Setup"].includes(i.group)
      );
    } else if (activeTab === "actions") {
      combined = combined.filter((i) => i.group === "Quick Actions");
    } else if (activeTab === "live") {
      combined = combined.filter((i) => i.group === "Live Records");
    }

    if (!q) {
      return combined;
    }

    return combined.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.description && item.description.toLowerCase().includes(q)) ||
        (item.shortcut && item.shortcut.toLowerCase().includes(q))
    );
  }, [query, activeTab, staticItems, liveItems]);

  // Keep selected index within bounds
  useEffect(() => {
    setSelectedIndex(0);
  }, [query, activeTab]);

  // Keyboard navigation inside palette
  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1 < filteredItems.length ? prev + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 >= 0 ? prev - 1 : filteredItems.length - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const selected = filteredItems[selectedIndex];
      if (selected) {
        executeAction(selected);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  }

  function executeAction(item: PaletteAction) {
    onClose();
    if (item.action) {
      item.action();
    } else if (item.href) {
      router.push(item.href);
    }
  }

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-xs p-4 pt-14 sm:pt-20 select-none animate-in fade-in-0 duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-black/10 bg-white shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-150 max-h-[82vh]"
        onKeyDown={handleKeyDown}
      >
        {/* Top Search Bar */}
        <div className="flex items-center border-b border-black/[0.08] px-4 py-3.5 gap-3 bg-white">
          <Search className="h-4 w-4 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Search commands, orders, SKUs, customers, or routes..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 bg-transparent text-sm font-medium text-black placeholder:text-zinc-400 focus:outline-none"
          />
          {isSearchingLive && (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400 shrink-0" />
          )}
          {query && (
            <button
              onClick={() => setQuery("")}
              className="rounded-lg p-1 text-zinc-400 hover:text-black hover:bg-zinc-100 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded-md border border-black/10 bg-zinc-50 px-1.5 py-0.5 text-[10px] font-mono font-bold text-zinc-500 shadow-2xs">
            ESC
          </kbd>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 px-3 py-2 border-b border-black/[0.06] bg-zinc-50/70 overflow-x-auto text-xs">
          <button
            onClick={() => setActiveTab("all")}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
              activeTab === "all"
                ? "bg-black text-white shadow-xs"
                : "text-zinc-600 hover:text-black hover:bg-white"
            }`}
          >
            All ({filteredItems.length})
          </button>
          <button
            onClick={() => setActiveTab("nav")}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
              activeTab === "nav"
                ? "bg-black text-white shadow-xs"
                : "text-zinc-600 hover:text-black hover:bg-white"
            }`}
          >
            Pages
          </button>
          <button
            onClick={() => setActiveTab("actions")}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
              activeTab === "actions"
                ? "bg-black text-white shadow-xs"
                : "text-zinc-600 hover:text-black hover:bg-white"
            }`}
          >
            Quick Actions
          </button>
          {liveItems.length > 0 && (
            <button
              onClick={() => setActiveTab("live")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 ${
                activeTab === "live"
                  ? "bg-black text-white shadow-xs"
                  : "text-zinc-600 hover:text-black hover:bg-white"
              }`}
            >
              <span>Live Results</span>
              <span className="rounded-full bg-emerald-500/20 text-emerald-700 px-1.5 py-0.2 text-[9px]">
                {liveItems.length}
              </span>
            </button>
          )}
        </div>

        {/* Results List */}
        <div ref={listRef} className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredItems.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-400 mb-2">
                <Search className="h-5 w-5" />
              </div>
              <p className="text-xs font-bold text-black">No matching commands or records found</p>
              <p className="text-[11px] text-zinc-500 mt-1">
                Try searching for an order number like &quot;ORD&quot;, a SKU, or a page name.
              </p>
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const IconComp = item.icon;
              const isSelected = idx === selectedIndex;

              return (
                <button
                  key={item.id}
                  onClick={() => executeAction(item)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs transition-all text-left ${
                    isSelected ? "bg-black text-white shadow-sm" : "text-black hover:bg-zinc-100/80"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        isSelected ? "bg-white/20 text-white" : "bg-zinc-100 text-zinc-700"
                      }`}
                    >
                      <IconComp className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 truncate">
                      <div className="flex items-center gap-2">
                        <span className="font-bold truncate">{item.label}</span>
                        {item.group === "Live Records" && (
                          <span
                            className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-bold uppercase ${
                              isSelected
                                ? "bg-white/20 text-white"
                                : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            }`}
                          >
                            Live
                          </span>
                        )}
                      </div>
                      {item.description && (
                        <p
                          className={`text-[11px] truncate mt-0.5 ${
                            isSelected ? "text-zinc-300" : "text-zinc-500"
                          }`}
                        >
                          {item.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0 ml-3">
                    {item.meta && <div>{item.meta}</div>}
                    {item.shortcut ? (
                      <kbd
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          isSelected
                            ? "bg-white/20 text-white"
                            : "border border-black/10 bg-zinc-50 text-zinc-500 shadow-2xs"
                        }`}
                      >
                        {item.shortcut}
                      </kbd>
                    ) : (
                      <span
                        className={`text-[10px] uppercase font-mono tracking-wider ${
                          isSelected ? "text-zinc-400" : "text-zinc-400"
                        }`}
                      >
                        {item.group}
                      </span>
                    )}
                    <ArrowRight
                      className={`h-3.5 w-3.5 opacity-60 ${
                        isSelected ? "text-white" : "text-zinc-400"
                      }`}
                    />
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Hotkey Legend */}
        <div className="flex items-center justify-between border-t border-black/[0.08] bg-zinc-50/80 px-4 py-2.5 text-[11px] text-zinc-500">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-black/10 bg-white px-1 py-0.2 font-mono font-bold text-black shadow-2xs">
                ↑↓
              </kbd>{" "}
              navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-black/10 bg-white px-1.5 py-0.2 font-mono font-bold text-black shadow-2xs">
                ↵
              </kbd>{" "}
              open
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                onClose();
                onOpenShortcuts();
              }}
              className="inline-flex items-center gap-1 hover:text-black font-semibold transition-colors"
            >
              <kbd className="rounded border border-black/10 bg-white px-1.5 py-0.2 font-mono font-bold text-black shadow-2xs">
                ?
              </kbd>
              <span>Shortcuts</span>
            </button>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-black/10 bg-white px-1.5 py-0.2 font-mono font-bold text-black shadow-2xs">
                esc
              </kbd>
              <span>close</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
