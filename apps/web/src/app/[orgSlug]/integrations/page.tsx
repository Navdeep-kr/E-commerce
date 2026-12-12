"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import {
  Plug,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Copy,
  ShieldCheck,
  ArrowRight,
  ShoppingBag,
  Activity,
  X,
  Plus,
  Trash2,
  Loader2,
  Globe,
  Search,
  Store,
  Layers,
} from "lucide-react";
import { KPICard as KpiCard } from "@/components/ui/kpi-card";
import {
  DeadLetterQueueTab,
  OutageSimulationTab,
  type DlqItemRow,
} from "@/components/integrations/dlq-and-sim-tabs";
import { StockSyncTab, type StockSyncEventRow } from "@/components/integrations/stock-sync-tab";
import {
  MARKETPLACE_CATALOG,
  type ChannelPlatform,
  type MarketplaceDefinition,
} from "@storefront-ops/integrations";

interface IntegrationItemView {
  id: string;
  platform: ChannelPlatform;
  category?: string;
  region?: string;
  name: string;
  sellerId?: string;
  lastSyncAt: string;
  endpoint: string;
  customStore?: boolean;
  stockSyncEnabled?: boolean;
  safetyBuffer?: number;
  metrics?: Record<string, string | number>;
}

function IntegrationsContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const orgSlug = (params?.orgSlug as string) || "acme-commerce";

  const [activeTab, setActiveTab] = useState<
    "directory" | "connections" | "stock_sync" | "dlq" | "simulation"
  >("directory");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [directorySearch, setDirectorySearch] = useState("");
  const [integrations, setIntegrations] = useState<IntegrationItemView[]>([]);
  const [catalog, setCatalog] = useState<MarketplaceDefinition[]>(MARKETPLACE_CATALOG);
  const [dlqItems, setDlqItems] = useState<DlqItemRow[]>([]);
  const [stockSyncEvents, setStockSyncEvents] = useState<StockSyncEventRow[]>([]);
  const [stockSyncSummary, setStockSyncSummary] = useState<{
    totalSynced: number;
    queuedRetryCount: number;
    protectedChannelsCount: number;
    lastBroadcastAt: string | null;
  }>({ totalSynced: 0, queuedRetryCount: 0, protectedChannelsCount: 0, lastBroadcastAt: null });
  const [isBroadcastingStock, setIsBroadcastingStock] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  // Connect Store Modal State
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [modalPlatform, setModalPlatform] = useState<ChannelPlatform>("amazon");
  const [storeName, setStoreName] = useState("");
  const [sellerId, setSellerId] = useState("");
  const [marketplaceRegion, setMarketplaceRegion] = useState("Amazon.in (India)");
  const [shopDomain, setShopDomain] = useState("");
  const [storeUrl, setStoreUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [consumerKey, setConsumerKey] = useState("");
  const [consumerSecret, setConsumerSecret] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Outage simulation state
  const [isSimulatedOutage, setIsSimulatedOutage] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const fetchStatus = async () => {
    try {
      const [statusRes, stockRes] = await Promise.all([
        fetch("/api/integrations/status"),
        fetch("/api/integrations/stock-sync"),
      ]);
      const data = await statusRes.json();
      if (data.integrations) setIntegrations(data.integrations);
      if (data.availableCatalog) setCatalog(data.availableCatalog);
      if (data.deadLetterQueue) setDlqItems(data.deadLetterQueue);

      const stockData = await stockRes.json();
      if (stockData.events) setStockSyncEvents(stockData.events);
      if (stockData.summary) setStockSyncSummary(stockData.summary);
      if (typeof stockData.outageActive === "boolean") {
        setIsSimulatedOutage(stockData.outageActive);
      }
    } catch {}
  };

  const handleBroadcastStockAll = async (storeId?: string) => {
    setIsBroadcastingStock(true);
    try {
      const res = await fetch("/api/integrations/stock-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "broadcast_all", storeId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message);
        await fetchStatus();
      } else {
        showToast(data.error || "Failed to broadcast stock.");
      }
    } catch {
      showToast("Network error broadcasting stock.");
    } finally {
      setIsBroadcastingStock(false);
    }
  };

  const handleUpdateStoreSyncSettings = async (
    storeId: string,
    settings: { stockSyncEnabled?: boolean; safetyBuffer?: number }
  ) => {
    try {
      const res = await fetch("/api/integrations/stock-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_store_settings", storeId, ...settings }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message);
        await fetchStatus();
      } else {
        showToast(data.error || "Failed to update stock sync settings.");
      }
    } catch {
      showToast("Network error updating sync settings.");
    }
  };

  const handleToggleOutage = async (active: boolean) => {
    try {
      const res = await fetch("/api/integrations/stock-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_outage", active }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message);
        await fetchStatus();
      }
    } catch {
      showToast("Network error toggling outage simulation.");
    }
  };

  const handleRetryStockQueue = async () => {
    try {
      const res = await fetch("/api/integrations/stock-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retry_pending" }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message);
        await fetchStatus();
      }
    } catch {
      showToast("Network error retrying queued stock updates.");
    }
  };

  useEffect(() => {
    fetchStatus();
    if (searchParams.get("connected") === "shopify") {
      const shop = searchParams.get("shop") || "Shopify Store";
      showToast(`Successfully installed and connected ${shop} via Shopify Partner App OAuth!`);
    }
  }, [searchParams, orgSlug]);

  const activeDefinition = catalog.find((c) => c.id === modalPlatform) || MARKETPLACE_CATALOG[0];

  const openModalForPlatform = (platform: ChannelPlatform) => {
    const def = catalog.find((c) => c.id === platform);
    setModalPlatform(platform);
    setStoreName("");
    setSellerId("");
    setShopDomain("");
    setStoreUrl("");
    setApiKey("");
    setConsumerKey("");
    setConsumerSecret("");
    setMarketplaceRegion(def?.regionOptions?.[0] || def?.region || "Global");
    setConnectModalOpen(true);
  };

  const handleConnectStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const res = await fetch("/api/integrations/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: modalPlatform,
          name: storeName || activeDefinition.name,
          sellerId: sellerId || undefined,
          marketplaceRegion: marketplaceRegion || undefined,
          shopDomain: modalPlatform === "shopify" ? shopDomain : undefined,
          storeUrl: modalPlatform === "woocommerce" ? storeUrl : undefined,
          apiKey: apiKey || undefined,
          consumerKey: modalPlatform === "woocommerce" ? consumerKey : undefined,
          consumerSecret: modalPlatform === "woocommerce" ? consumerSecret : undefined,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message);
        setConnectModalOpen(false);
        setActiveTab("connections");
        await fetchStatus();
      } else {
        showToast(data.error || "Failed to connect sales channel.");
      }
    } catch {
      showToast("Network error connecting sales channel.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSyncNow = async (integration: IntegrationItemView) => {
    setSyncingId(integration.id);
    try {
      const res = await fetch("/api/integrations/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId: integration.id }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message);
        await fetchStatus();
      } else {
        showToast(data.error || "Sync failed.");
      }
    } catch {
      showToast("Network error triggering sync.");
    } finally {
      setSyncingId(null);
    }
  };

  const handleDisconnect = async (storeId: string) => {
    try {
      const res = await fetch("/api/integrations/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message);
        await fetchStatus();
      } else {
        showToast(data.error || "Failed to disconnect integration.");
      }
    } catch {
      showToast("Network error disconnecting integration.");
    }
  };

  const handleRetryDlq = async (dlqId: string) => {
    try {
      const res = await fetch("/api/integrations/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dlqId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setDlqItems((prev) => prev.filter((d) => d.id !== dlqId));
        showToast(data.message);
      }
    } catch {
      showToast("Network error retrying DLQ item.");
    }
  };

  const filteredCatalog = catalog.filter((item) => {
    const matchesCategory =
      categoryFilter === "all" ||
      (categoryFilter === "shipping"
        ? item.category === "shipping" || item.category === "payments"
        : item.category === categoryFilter);
    const q = directorySearch.toLowerCase().trim();
    const matchesSearch =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.shortName.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  const totalIngested = integrations.reduce(
    (sum, i) => sum + (Number(i.metrics?.ordersIngested) || 0),
    0
  );

  return (
    <div className="space-y-6 bg-white min-h-screen text-black">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-lg bg-white border-2 border-emerald-500 px-4 py-3 text-sm font-bold text-emerald-700 shadow-xl">
          <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-emerald-600" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-200 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-orange-600">
              Omnichannel Connectors
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-black border border-zinc-300">
              14+ Supported Marketplaces &amp; Platforms
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-black">
            Sales Channels &amp; Marketplace Hub
          </h1>
          <p className="mt-0.5 text-sm text-zinc-600">
            Unify orders &amp; stock across Amazon, Flipkart, Meesho, Myntra, AJIO, Nykaa, Shopify,
            WooCommerce, Walmart, eBay, Etsy, and TikTok Shop.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setActiveTab("simulation")}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-black hover:bg-zinc-100 transition-colors shadow-sm"
          >
            <Activity className="h-4 w-4 text-black" />
            <span>Test Outage &amp; Replay</span>
          </button>
          <button
            onClick={() => {
              setActiveTab("directory");
              setCategoryFilter("all");
            }}
            className="flex items-center gap-1.5 rounded-lg bg-black px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Connect Sales Channel</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Supported Platforms"
          value={String(catalog.length)}
          description="Amazon, Flipkart, Meesho, Shopify + more"
          icon={<Globe className="h-5 w-5 text-black" />}
        />
        <KpiCard
          title="Active Connections"
          value={String(integrations.length)}
          description="Live channels feeding workspace"
          icon={<Plug className="h-5 w-5 text-emerald-600" />}
        />
        <KpiCard
          title="Channel Orders Synced"
          value={totalIngested.toLocaleString()}
          description="Normalized into integer minor units"
          icon={<ShoppingBag className="h-5 w-5 text-black" />}
        />
        <KpiCard
          title="Dead Letter Queue"
          value={String(dlqItems.length)}
          description="Quarantined retry events"
          icon={<AlertTriangle className="h-5 w-5 text-orange-600" />}
        />
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200">
        <button
          onClick={() => setActiveTab("directory")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold whitespace-nowrap transition-colors ${
            activeTab === "directory"
              ? "border-black text-black"
              : "border-transparent text-zinc-600 hover:text-black"
          }`}
        >
          <Store className="h-4 w-4" />
          <span>Marketplace Directory ({catalog.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("connections")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold whitespace-nowrap transition-colors ${
            activeTab === "connections"
              ? "border-black text-black"
              : "border-transparent text-zinc-600 hover:text-black"
          }`}
        >
          <Plug className="h-4 w-4" />
          <span>Active Connections ({integrations.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("stock_sync")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold whitespace-nowrap transition-colors ${
            activeTab === "stock_sync"
              ? "border-black text-black"
              : "border-transparent text-zinc-600 hover:text-black"
          }`}
        >
          <Layers className="h-4 w-4 text-emerald-600" />
          <span>Stock Sync Outbox</span>
          <span className="rounded-full bg-white border border-zinc-300 px-2 py-0.5 text-[10px] text-black font-mono font-bold">
            {stockSyncEvents.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("dlq")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold whitespace-nowrap transition-colors ${
            activeTab === "dlq"
              ? "border-black text-black"
              : "border-transparent text-zinc-600 hover:text-black"
          }`}
        >
          <AlertTriangle className="h-4 w-4 text-orange-600" />
          <span>Dead Letter Queue</span>
          <span className="rounded-full bg-white border border-orange-400 px-2 py-0.5 text-[10px] text-orange-600 font-mono font-bold">
            {dlqItems.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("simulation")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold whitespace-nowrap transition-colors ${
            activeTab === "simulation"
              ? "border-black text-black"
              : "border-transparent text-zinc-600 hover:text-black"
          }`}
        >
          <Activity className="h-4 w-4 text-emerald-600" />
          <span>Outage &amp; Replay Simulator</span>
        </button>
      </div>

      {/* Tab 1: Marketplace & Channel Directory */}
      {activeTab === "directory" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {[
                { id: "all", label: "All Platforms" },
                {
                  id: "indian_marketplace",
                  label: "Indian Marketplaces (Amazon, Flipkart, Meesho...)",
                },
                {
                  id: "global_marketplace",
                  label: "Global Marketplaces (Walmart, eBay, Etsy, TikTok)",
                },
                { id: "d2c_storefront", label: "D2C Storefronts (Shopify, Woo)" },
                { id: "shipping", label: "Shipping & Payments" },
              ].map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`rounded-lg px-3 py-1.5 font-bold border transition-colors ${
                    categoryFilter === cat.id
                      ? "bg-black text-white border-black"
                      : "bg-white text-zinc-600 border-zinc-200 hover:border-black hover:text-black"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
              <input
                type="text"
                placeholder="Search Amazon, Flipkart, Meesho..."
                value={directorySearch}
                onChange={(e) => setDirectorySearch(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white pl-8 pr-3 py-1.5 text-xs text-black"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCatalog.map((item) => {
              const connectedCount = integrations.filter((i) => i.platform === item.id).length;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-zinc-200 bg-white p-5 flex flex-col justify-between space-y-4 hover:border-black transition-all shadow-sm"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded border border-zinc-300 bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-black">
                        {item.shortName} &bull; {item.defaultCurrency}
                      </span>
                      {connectedCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                          {connectedCount} Connected
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-zinc-500">
                          {item.region}
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-black">{item.name}</h3>
                    <p className="text-xs text-zinc-600 leading-relaxed">{item.description}</p>

                    <div className="flex flex-wrap gap-1 pt-1">
                      {item.capabilities.map((cap) => (
                        <span
                          key={cap}
                          className="rounded bg-zinc-50 border border-zinc-200 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700"
                        >
                          {cap}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-zinc-100 flex items-center justify-between">
                    <span className="text-[10px] font-mono text-zinc-400 truncate max-w-[160px]">
                      {item.webhookEndpoint}
                    </span>
                    <button
                      onClick={() => openModalForPlatform(item.id)}
                      className="rounded-lg bg-black px-3.5 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 transition-colors"
                    >
                      {connectedCount > 0 ? "Add Store" : `Connect ${item.shortName}`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 2: Active Connections */}
      {activeTab === "connections" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {integrations.map((int) => (
            <div
              key={int.id}
              className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4 shadow-sm"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-white border border-zinc-300 text-black font-mono text-[10px] font-bold uppercase px-1.5 py-0.5">
                      {int.platform || int.category}
                    </span>
                    {int.region && (
                      <span className="rounded bg-zinc-50 border border-zinc-200 text-zinc-700 text-[10px] font-semibold px-1.5 py-0.5">
                        {int.region}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                      <span className="h-2 w-2 rounded-full bg-emerald-600" />
                      Connected
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-black mt-1">{int.name}</h3>
                  <p className="text-xs text-zinc-500 font-medium">
                    Last synced: {int.lastSyncAt}
                    {int.sellerId ? ` • Seller/Store ID: ${int.sellerId}` : ""}
                  </p>
                </div>

                {int.customStore && (
                  <button
                    onClick={() => handleDisconnect(int.id)}
                    className="p-1.5 text-zinc-400 hover:text-red-600 rounded hover:bg-zinc-100 transition-colors"
                    title="Disconnect integration"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Webhook Endpoint */}
              <div className="rounded-lg bg-zinc-50 p-3 border border-zinc-200 space-y-1.5 text-xs">
                <span className="text-[11px] text-zinc-600 font-bold uppercase">
                  Webhook Ingestion Endpoint:
                </span>
                <div className="flex items-center justify-between font-mono text-black bg-white p-2 rounded border border-zinc-300">
                  <span className="text-xs truncate">{int.endpoint}</span>
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(int.endpoint);
                      showToast(`Copied ${int.endpoint} to clipboard!`);
                    }}
                    className="p-1 text-zinc-500 hover:text-black ml-2"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Metrics */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                {Object.entries(int.metrics || {}).map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-white p-2 border border-zinc-200 shadow-xs">
                    <p className="text-[10px] text-zinc-500 font-semibold uppercase">
                      {k.replace(/([A-Z])/g, " $1")}
                    </p>
                    <p className="text-sm font-bold font-mono text-black mt-0.5">{String(v)}</p>
                  </div>
                ))}
              </div>

              {int.customStore && !["stripe", "carrier"].includes(int.platform) && (
                <div className="rounded-lg bg-zinc-50 border border-zinc-200 p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-black">Auto Stock Push:</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateStoreSyncSettings(int.id, {
                          stockSyncEnabled: !(int.stockSyncEnabled !== false),
                        })
                      }
                      className={`rounded border px-2 py-0.5 font-bold transition-colors ${
                        int.stockSyncEnabled !== false
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white text-zinc-600 border-zinc-300"
                      }`}
                    >
                      {int.stockSyncEnabled !== false ? "ON" : "OFF"}
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="font-semibold text-zinc-600 mr-1">Buffer:</span>
                    {[0, 2, 5, 10].map((buf) => (
                      <button
                        key={buf}
                        type="button"
                        onClick={() => handleUpdateStoreSyncSettings(int.id, { safetyBuffer: buf })}
                        className={`rounded border px-1.5 py-0.5 font-mono font-bold transition-colors ${
                          (int.safetyBuffer || 0) === buf
                            ? "bg-black text-white border-black"
                            : "bg-white text-zinc-700 border-zinc-300 hover:border-black"
                        }`}
                      >
                        {buf}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-zinc-200 flex items-center justify-between text-xs">
                <span className="text-emerald-700 font-bold flex items-center gap-1 text-[11px]">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  HMAC-SHA256 Enforced
                </span>
                <button
                  disabled={syncingId === int.id}
                  onClick={() => handleSyncNow(int)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1 font-bold text-black hover:bg-zinc-100 transition-colors shadow-xs disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${syncingId === int.id ? "animate-spin" : ""}`} />
                  <span>{syncingId === int.id ? "Syncing..." : "Sync Orders Now"}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 3: Omnichannel Stock Sync Outbox */}
      {activeTab === "stock_sync" && (
        <StockSyncTab
          stockSyncSummary={stockSyncSummary}
          stockSyncEvents={stockSyncEvents}
          isBroadcastingStock={isBroadcastingStock}
          onBroadcastAll={() => handleBroadcastStockAll()}
          onRetryQueue={handleRetryStockQueue}
        />
      )}

      {/* Tab 4: Dead Letter Queue */}
      {activeTab === "dlq" && (
        <DeadLetterQueueTab dlqItems={dlqItems} onRetryDlq={handleRetryDlq} />
      )}

      {/* Tab 4: Outage & Replay Simulator */}
      {activeTab === "simulation" && (
        <OutageSimulationTab
          isSimulatedOutage={isSimulatedOutage}
          queuedRetryCount={stockSyncSummary.queuedRetryCount}
          onToggleOutage={handleToggleOutage}
          onFlushQueue={handleRetryStockQueue}
        />
      )}

      {/* Dedicated Single-Platform Connection Modal */}
      {connectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl space-y-4 text-black">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <div className="flex items-center gap-2">
                <Plug className="h-4 w-4 text-black" />
                <div>
                  <h3 className="text-base font-bold text-black">
                    Connect {activeDefinition.shortName}
                  </h3>
                  <p className="text-[11px] text-zinc-500">{activeDefinition.name}</p>
                </div>
              </div>
              <button
                onClick={() => setConnectModalOpen(false)}
                className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 hover:text-black transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConnectStore} className="space-y-3.5">
              {activeDefinition.regionOptions && activeDefinition.regionOptions.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-black mb-1.5">
                    Marketplace Region
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {activeDefinition.regionOptions.map((r) => {
                      const selected = marketplaceRegion === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setMarketplaceRegion(r)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                            selected
                              ? "bg-black text-white border-black"
                              : "bg-white text-zinc-700 border-zinc-200 hover:border-black hover:text-black"
                          }`}
                        >
                          {r}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-black mb-1">
                  Store / Seller Account Label
                </label>
                <input
                  type="text"
                  required
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder={`e.g. Acme ${activeDefinition.shortName} Store`}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-black placeholder-zinc-400 focus:border-black focus:outline-none"
                />
              </div>

              {modalPlatform === "shopify" ? (
                <>
                  <div className="rounded-lg border border-zinc-200 bg-white p-2.5 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold text-black block">
                        1-Click Shopify App Install (OAuth)
                      </span>
                      <span className="text-[10px] font-bold text-green-700">
                        Recommended for live stores
                      </span>
                    </div>
                    <a
                      href={`/api/integrations/shopify/authorize?shop=${encodeURIComponent(shopDomain || "my-store.myshopify.com")}&demo=true`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-black px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm shrink-0"
                    >
                      <Plug className="h-3.5 w-3.5 text-white" />
                      <span>Authorize Shopify</span>
                      <ArrowRight className="h-3 w-3 text-white" />
                    </a>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-black mb-1">
                        Shopify Domain (.myshopify.com)
                      </label>
                      <input
                        type="text"
                        required
                        value={shopDomain}
                        onChange={(e) => setShopDomain(e.target.value)}
                        placeholder="your-brand.myshopify.com"
                        className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-mono text-black"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-black mb-1">
                        Admin API Token (Optional demo)
                      </label>
                      <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="shpat_xxxxxxxxxxxxxxxxxxxx"
                        className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-mono text-black"
                      />
                    </div>
                  </div>
                </>
              ) : modalPlatform === "woocommerce" ? (
                <>
                  <div>
                    <label className="block text-xs font-bold text-black mb-1">Store URL</label>
                    <input
                      type="url"
                      required
                      value={storeUrl}
                      onChange={(e) => setStoreUrl(e.target.value)}
                      placeholder="https://store.example.com"
                      className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-mono text-black"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-black mb-1">
                        Consumer Key
                      </label>
                      <input
                        type="text"
                        required
                        value={consumerKey}
                        onChange={(e) => setConsumerKey(e.target.value)}
                        placeholder="ck_xxxxxxxxxxxx"
                        className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-mono text-black"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-black mb-1">
                        Consumer Secret
                      </label>
                      <input
                        type="password"
                        required
                        value={consumerSecret}
                        onChange={(e) => setConsumerSecret(e.target.value)}
                        placeholder="cs_xxxxxxxxxxxx"
                        className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-mono text-black"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-black mb-1">
                      {activeDefinition.sellerIdLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={sellerId}
                      onChange={(e) => setSellerId(e.target.value)}
                      placeholder={activeDefinition.sellerIdPlaceholder}
                      className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-mono text-black"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-black mb-1">
                      {activeDefinition.tokenLabel}
                    </label>
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder={activeDefinition.tokenPlaceholder}
                      className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-mono text-black"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2.5 border-t border-zinc-200">
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(false)}
                  className="px-4 py-1.5 text-xs font-bold text-zinc-600 hover:text-black transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-lg bg-black px-5 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors shadow-sm"
                >
                  {isSubmitting ? "Connecting Channel..." : `Connect ${activeDefinition.shortName}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function IntegrationsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-64 items-center justify-center bg-white text-black">
          <Loader2 className="h-6 w-6 animate-spin text-black" />
        </div>
      }
    >
      <IntegrationsContent />
    </Suspense>
  );
}
