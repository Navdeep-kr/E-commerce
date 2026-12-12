"use client";

import { KPICard as KpiCard } from "@/components/ui/kpi-card";
import { type ApiKeyRecord, type ApiScope } from "@storefront-ops/core";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCode,
  Key,
  Plus,
  Send,
  Shield,
  Terminal,
  X,
} from "lucide-react";
import React, { useEffect, useState } from "react";

export default function ApiKeysSettingsPage() {
  const [activeTab, setActiveTab] = useState<"keys" | "webhooks" | "docs">("keys");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // API Keys state
  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>([]);

  // Outbound Webhooks state
  const [webhooks, setWebhooks] = useState<
    Array<{
      id: string;
      targetUrl: string;
      url?: string;
      subscribedEvents: string[];
      secret: string;
    }>
  >([]);

  useEffect(() => {
    fetch("/api/v1/keys")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.keys) setApiKeys(data.keys);
      })
      .catch(() => {});

    fetch("/api/v1/webhooks")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.subscriptions) setWebhooks(data.subscriptions);
      })
      .catch(() => {});
  }, []);

  // Modal State
  const [generateModalOpen, setGenerateModalOpen] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyEnv, setNewKeyEnv] = useState<"live" | "test">("live");
  const [selectedScopes, setSelectedScopes] = useState<ApiScope[]>([
    "orders:read",
    "inventory:read",
  ]);
  const [revealedRawKey, setRevealedRawKey] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;

    try {
      const res = await fetch("/api/v1/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newKeyName,
          environment: newKeyEnv,
          scopes: selectedScopes,
        }),
      });
      const data = await res.json();
      if (res.ok && data.apiKeyRecord) {
        setApiKeys((prev) => [data.apiKeyRecord, ...prev]);
        setRevealedRawKey(data.rawKey);
        showToast("API key generated and persisted! Copy it now (will not be shown again).");
      } else {
        showToast(data.error || "Failed to generate API key.");
      }
    } catch {
      showToast("Network error creating API key.");
    }
  };

  const handleRevokeKey = async (k: ApiKeyRecord) => {
    try {
      const res = await fetch(`/api/v1/keys?id=${encodeURIComponent(k.id)}`, { method: "DELETE" });
      if (res.ok) {
        setApiKeys((prev) => prev.filter((item) => item.id !== k.id));
        showToast(`Revoked key ${k.name}.`);
      }
    } catch {
      showToast("Failed to revoke key.");
    }
  };

  const handleTestWebhookPing = async (secret: string) => {
    try {
      const res = await fetch("/api/v1/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ping", secret }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(`HMAC Signature Verified: ${data.headerValue.slice(0, 24)}...`);
      }
    } catch {
      showToast("Ping failed.");
    }
  };

  return (
    <div className="space-y-6 bg-white min-h-screen text-black">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-lg bg-white border-2 border-green-500 px-4 py-3 text-sm text-green-700 shadow-xl">
          <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-green-600" />
          <span className="font-semibold text-black">{toastMessage}</span>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-200 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-600">
              Developer Platform
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-black border border-zinc-200">
              OpenAPI 3.1 & REST v1
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-black">
            API Keys & Outbound Webhooks
          </h1>
          <p className="mt-0.5 text-sm text-zinc-600">
            Scoped developer credentials, rate-limiting headers, HMAC-signed outbound webhooks, and
            OpenAPI schema.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              setGenerateModalOpen(true);
              setRevealedRawKey(null);
            }}
            className="flex items-center gap-2 rounded-lg bg-black px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-zinc-800 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Generate New API Key</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Active API Keys"
          value={String(apiKeys.length)}
          description="Live & Test developer keys"
          icon={<Key className="h-5 w-5 text-black" />}
        />
        <KpiCard
          title="Rate Limit Default"
          value="120 req/min"
          description="Sliding window per credential"
          icon={<Shield className="h-5 w-5 text-orange-600" />}
        />
        <KpiCard
          title="Outbound Webhooks"
          value={String(webhooks.length)}
          description="HMAC-SHA256 signed delivery"
          icon={<Send className="h-5 w-5 text-green-600" />}
        />
        <KpiCard
          title="OpenAPI Spec"
          value="3.1.0 Ready"
          description="Swagger & Postman compatible"
          icon={<FileCode className="h-5 w-5 text-black" />}
        />
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-zinc-200">
        <button
          onClick={() => setActiveTab("keys")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold transition-colors ${
            activeTab === "keys"
              ? "border-black text-black"
              : "border-transparent text-zinc-500 hover:text-black"
          }`}
        >
          <Key className="h-4 w-4" />
          <span>API Keys ({apiKeys.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("webhooks")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold transition-colors ${
            activeTab === "webhooks"
              ? "border-black text-black"
              : "border-transparent text-zinc-500 hover:text-black"
          }`}
        >
          <Send className="h-4 w-4" />
          <span>Outbound Webhooks ({webhooks.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("docs")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold transition-colors ${
            activeTab === "docs"
              ? "border-black text-black"
              : "border-transparent text-zinc-500 hover:text-black"
          }`}
        >
          <Terminal className="h-4 w-4" />
          <span>Interactive cURL Playground & OpenAPI</span>
        </button>
      </div>

      {/* Tab 1: API Keys Management */}
      {activeTab === "keys" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-white text-xs font-bold text-black uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Key Name</th>
                  <th className="py-3 px-4">Environment</th>
                  <th className="py-3 px-4">Key Preview</th>
                  <th className="py-3 px-4">Granted Scopes</th>
                  <th className="py-3 px-4">Rate Limit</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 font-medium text-xs">
                {apiKeys.map((k) => (
                  <tr key={k.id} className="hover:bg-zinc-50 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-black">{k.name}</td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-bold uppercase ${
                          k.keyPrefix === "sf_live_"
                            ? "bg-white text-green-700 border border-green-300"
                            : "bg-white text-orange-600 border border-orange-300"
                        }`}
                      >
                        {k.keyPrefix.replace("sf_", "").replace("_", "")}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-zinc-700 font-semibold">
                      {k.preview}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1">
                        {k.scopes.map((s) => (
                          <span
                            key={s}
                            className="rounded bg-white border border-zinc-300 text-[10px] font-mono text-black font-semibold px-1.5 py-0.5"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-zinc-600 font-medium">
                      {k.rateLimitPerMin} req/min
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => handleRevokeKey(k)}
                        className="text-red-600 hover:underline font-bold"
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Outbound Webhooks */}
      {activeTab === "webhooks" && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl border border-zinc-200 bg-white shadow-sm">
            <h3 className="text-base font-bold text-black">Outbound Webhooks Dispatcher</h3>
            <p className="text-xs text-zinc-600 mt-0.5">
              Storefront Ops automatically signs outbound events using timestamped HMAC-SHA256
              (`X-Storefront-Signature`).
            </p>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-200 shadow-sm">
            {webhooks.map((wh) => (
              <div
                key={wh.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white"
              >
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm text-black">{wh.targetUrl}</span>
                    <span className="rounded bg-white text-green-700 border border-green-300 px-2 py-0.5 text-[10px] font-bold">
                      Active
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {wh.subscribedEvents.map((evt: string) => (
                      <span
                        key={evt}
                        className="rounded bg-white border border-zinc-300 text-[10px] font-mono text-black font-semibold px-2 py-0.5"
                      >
                        {evt}
                      </span>
                    ))}
                  </div>
                  <p className="font-mono text-zinc-500 text-[11px] pt-1">
                    Signing Secret: {wh.secret.slice(0, 10)}... (HMAC-SHA256)
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleTestWebhookPing(wh.secret)}
                    className="flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-black hover:bg-zinc-100 shadow-xs transition-colors"
                  >
                    <Send className="h-3 w-3" />
                    <span>Send Test Ping</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Interactive cURL Playground */}
      {activeTab === "docs" && (
        <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-6 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-black">Developer Quickstart Playground</h3>
              <p className="text-xs text-zinc-600 mt-0.5">
                Copy ready-to-run cURL commands authenticated with your API key to test order sync
                and stock queries in &lt; 15 minutes.
              </p>
            </div>
            <a
              href="/api/v1/openapi"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-black hover:bg-zinc-100 shadow-xs transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>View OpenAPI 3.1 JSON</span>
            </a>
          </div>

          <div className="space-y-4">
            {/* Example 1: Fetch Orders */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-black">
                1. Query Orders (GET /api/v1/orders)
              </span>
              <div className="rounded-lg bg-white p-3 border border-zinc-200 font-mono text-xs text-black flex items-center justify-between shadow-xs">
                <span>
                  curl -X GET https://api.storefrontops.com/api/v1/orders -H &quot;Authorization:
                  Bearer sf_live_demo1234567890abcdef12345678&quot;
                </span>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(
                      'curl -X GET https://api.storefrontops.com/api/v1/orders -H "Authorization: Bearer sf_live_demo1234567890abcdef12345678"'
                    );
                    showToast("cURL command copied!");
                  }}
                  className="p-1 text-zinc-500 hover:text-black transition-colors"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Example 2: Query Inventory */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-black">
                2. Query Stock Levels (GET /api/v1/inventory)
              </span>
              <div className="rounded-lg bg-white p-3 border border-zinc-200 font-mono text-xs text-black flex items-center justify-between shadow-xs">
                <span>
                  curl -X GET https://api.storefrontops.com/api/v1/inventory -H &quot;Authorization:
                  Bearer sf_live_demo1234567890abcdef12345678&quot;
                </span>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(
                      'curl -X GET https://api.storefrontops.com/api/v1/inventory -H "Authorization: Bearer sf_live_demo1234567890abcdef12345678"'
                    );
                    showToast("cURL command copied!");
                  }}
                  className="p-1 text-zinc-500 hover:text-black transition-colors"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Generate API Key Modal */}
      {generateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl space-y-5 text-black">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <h3 className="text-lg font-bold text-black">Generate New Scoped API Key</h3>
              <button
                onClick={() => setGenerateModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-black transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {revealedRawKey ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-green-400 bg-white p-4 space-y-2 shadow-xs">
                  <p className="text-xs font-bold text-green-700 uppercase">
                    Save Your API Key Now
                  </p>
                  <p className="text-xs text-zinc-600">
                    For security reasons, this raw key will only be displayed once. If you lose it,
                    you will need to generate a new key.
                  </p>
                  <div className="flex items-center justify-between bg-white p-2.5 rounded border border-zinc-300 font-mono text-xs text-black break-all shadow-xs">
                    <span>{revealedRawKey}</span>
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(revealedRawKey);
                        showToast("Copied API key to clipboard!");
                      }}
                      className="p-1 text-zinc-500 hover:text-black ml-2 transition-colors"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    onClick={() => setGenerateModalOpen(false)}
                    className="rounded-lg bg-black px-5 py-2 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm"
                  >
                    Done & Close
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateKey} className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-black mb-1">
                    Key Description / Client Name:
                  </label>
                  <input
                    type="text"
                    required
                    value={newKeyName}
                    onChange={(e) => setNewKeyName(e.target.value)}
                    placeholder="e.g. NetSuite ERP Sync"
                    className="w-full rounded-lg bg-white border border-zinc-300 p-2.5 text-black placeholder:text-zinc-400 focus:outline-none focus:border-black shadow-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-black mb-1">Environment:</label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setNewKeyEnv("live")}
                      className={`p-2.5 rounded-lg border text-center transition-all ${
                        newKeyEnv === "live"
                          ? "border-2 border-black bg-white text-black font-bold shadow-xs"
                          : "border border-zinc-200 bg-white text-zinc-600"
                      }`}
                    >
                      Live (sf_live_...)
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewKeyEnv("test")}
                      className={`p-2.5 rounded-lg border text-center transition-all ${
                        newKeyEnv === "test"
                          ? "border-2 border-orange-600 bg-white text-orange-600 font-bold shadow-xs"
                          : "border border-zinc-200 bg-white text-zinc-600"
                      }`}
                    >
                      Test Sandbox (sf_test_...)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-black mb-1.5">Select Scopes:</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        "orders:read",
                        "orders:write",
                        "inventory:read",
                        "inventory:write",
                        "webhooks:manage",
                      ] as ApiScope[]
                    ).map((scope) => (
                      <label
                        key={scope}
                        className="flex items-center gap-2 rounded bg-white p-2 border border-zinc-200 cursor-pointer hover:border-zinc-300 transition-colors shadow-xs"
                      >
                        <input
                          type="checkbox"
                          checked={selectedScopes.includes(scope)}
                          onChange={(e) =>
                            setSelectedScopes((prev) =>
                              e.target.checked ? [...prev, scope] : prev.filter((s) => s !== scope)
                            )
                          }
                          className="rounded border-zinc-300 text-black focus:ring-0"
                        />
                        <span className="font-mono text-black font-semibold text-xs">{scope}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-3 border-t border-zinc-100">
                  <button
                    type="button"
                    onClick={() => setGenerateModalOpen(false)}
                    className="px-4 py-2 text-zinc-600 hover:text-black font-bold transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-black px-5 py-2 font-bold text-white hover:bg-zinc-800 shadow-sm transition-colors"
                  >
                    Generate Credentials
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
