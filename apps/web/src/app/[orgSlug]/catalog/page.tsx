"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";
import { Plus, Upload, FileSpreadsheet, Layers, PackageCheck, Sparkles, X } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { StatusPill } from "@/components/ui/status-pill";
import { MoneyMath } from "@storefront-ops/core";

interface ProductItem {
  id: string;
  title: string;
  sku: string;
  vendor: string;
  productType: string;
  status: string;
  priceMinor: number;
  costMinor: number;
  onHand: number;
  committed: number;
  available: number;
}

interface BundleItem {
  id: string;
  bundle_sku: string;
  title: string;
  price_minor: number;
  components: Array<{ sku: string; qtyPerBundle: number }>;
  availableBundles: number;
}

/**
 * Normalize messy CSV headers from Shopify, Amazon, Excel, or legacy ERPs into canonical fields.
 */
function normalizeMessyCsv(rawCsv: string): {
  normalizedCsv: string;
  mappedColumns: string[];
  rowsDetected: number;
} {
  const lines = rawCsv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return { normalizedCsv: rawCsv, mappedColumns: [], rowsDetected: 0 };
  }

  const rawHeaders = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  const findCol = (aliases: string[]) =>
    rawHeaders.findIndex((h) => aliases.some((a) => h.toLowerCase().includes(a)));

  const skuIdx = findCol(["sku", "variant sku", "item code", "code"]);
  const titleIdx = findCol(["title", "product name", "name", "description"]);
  const priceIdx = findCol(["price", "retail", "msrp", "selling"]);
  const costIdx = findCol(["cost", "cogs", "unit cost", "wholesale"]);
  const stockIdx = findCol(["stock", "qty", "quantity", "on_hand", "on hand", "inventory"]);
  const vendorIdx = findCol(["vendor", "brand", "supplier", "manufacturer"]);

  // Already canonical or unrecognized -> pass through cleanly
  if (skuIdx === -1 || titleIdx === -1) {
    return { normalizedCsv: rawCsv, mappedColumns: rawHeaders, rowsDetected: lines.length - 1 };
  }

  const mappedColumns = [
    `${rawHeaders[skuIdx]} -> sku`,
    `${rawHeaders[titleIdx]} -> title`,
    priceIdx >= 0 ? `${rawHeaders[priceIdx]} -> price` : "default(0) -> price",
    costIdx >= 0 ? `${rawHeaders[costIdx]} -> cost` : "default(0) -> cost",
    stockIdx >= 0 ? `${rawHeaders[stockIdx]} -> stock` : "default(0) -> stock",
  ];

  const outLines = ["sku,title,price,cost,stock,vendor"];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const sku = cols[skuIdx] || "";
    const title = (cols[titleIdx] || "").replace(/,/g, " ");
    const price = priceIdx >= 0 ? cols[priceIdx].replace(/[^0-9.]/g, "") || "0" : "0";
    const cost = costIdx >= 0 ? cols[costIdx].replace(/[^0-9.]/g, "") || "0" : "0";
    const stock = stockIdx >= 0 ? cols[stockIdx].replace(/[^0-9]/g, "") || "0" : "0";
    const vendor = vendorIdx >= 0 ? cols[vendorIdx] || "In-House" : "In-House";
    if (sku && title) {
      outLines.push(`${sku},${title},${price},${cost},${stock},${vendor}`);
    }
  }

  return {
    normalizedCsv: outLines.join("\n"),
    mappedColumns,
    rowsDetected: outLines.length - 1,
  };
}

export default function CatalogPage() {
  const params = useParams();
  const orgSlug = (params?.orgSlug as string) || "acme-commerce";

  const [activeTab, setActiveTab] = useState<"products" | "bundles">("products");
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [bundles, setBundles] = useState<BundleItem[]>([]);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [importStatus, setImportStatus] = useState<string | null>(null);

  // Add Product Modal
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSku, setNewSku] = useState("");
  const [newVendor, setNewVendor] = useState("In-House");
  const [newPrice, setNewPrice] = useState("45.00");
  const [newCost, setNewCost] = useState("15.00");
  const [newStock, setNewStock] = useState("50");

  // Create Bundle Modal
  const [bundleModalOpen, setBundleModalOpen] = useState(false);
  const [bundleSku, setBundleSku] = useState("");
  const [bundleTitle, setBundleTitle] = useState("");
  const [bundlePrice, setBundlePrice] = useState("99.00");
  const [comp1Sku, setComp1Sku] = useState("");
  const [comp1Qty, setComp1Qty] = useState("1");
  const [comp2Sku, setComp2Sku] = useState("");
  const [comp2Qty, setComp2Qty] = useState("1");

  const fetchCatalog = useCallback(async () => {
    try {
      const [prodRes, bndRes] = await Promise.all([
        fetch("/api/products?pageSize=100"),
        fetch("/api/inventory/locations-bundles"),
      ]);
      const prodData = prodRes.ok ? await prodRes.json() : null;
      const bndData = bndRes.ok ? await bndRes.json() : null;
      if (prodData?.items) {
        setProducts(prodData.items);
        if (prodData.items[0]) setComp1Sku((prev) => prev || prodData.items[0].sku);
        if (prodData.items[1]) setComp2Sku((prev) => prev || prodData.items[1].sku);
      }
      if (bndData?.bundles) setBundles(bndData.bundles);
    } catch {
      setProducts([]);
    }
  }, []);

  useEffect(() => {
    void fetchCatalog();
  }, [orgSlug, fetchCatalog]);

  const csvAnalysis = csvText.trim() ? normalizeMessyCsv(csvText) : null;

  async function handleImportSubmit(e: React.FormEvent) {
    e.preventDefault();
    setImportStatus("Validating mapped CSV rows...");
    const payloadCsv = csvAnalysis ? csvAnalysis.normalizedCsv : csvText;

    try {
      const res = await fetch("/api/products/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvContent: payloadCsv, dryRun: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImportStatus(`Import Error: ${data.errors?.[0]?.message || data.error}`);
        return;
      }
      setImportStatus(`Successfully imported ${data.importedCount} products!`);
      setTimeout(() => {
        setImportModalOpen(false);
        setImportStatus(null);
        setCsvText("");
        fetchCatalog();
      }, 1200);
    } catch {
      setImportStatus("Network error processing import");
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: newTitle,
        sku: newSku,
        vendor: newVendor,
        priceMinor: Math.round(parseFloat(newPrice || "0") * 100),
        costMinor: Math.round(parseFloat(newCost || "0") * 100),
        initialStock: parseInt(newStock || "0", 10),
      }),
    });
    if (res.ok) {
      setAddProductOpen(false);
      setNewTitle("");
      setNewSku("");
      fetchCatalog();
    }
  }

  async function handleCreateBundle(e: React.FormEvent) {
    e.preventDefault();
    const components = [
      { sku: comp1Sku, qtyPerBundle: Math.max(1, parseInt(comp1Qty || "1", 10)) },
    ];
    if (comp2Sku && comp2Sku !== comp1Sku) {
      components.push({ sku: comp2Sku, qtyPerBundle: Math.max(1, parseInt(comp2Qty || "1", 10)) });
    }
    const res = await fetch("/api/inventory/locations-bundles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_bundle",
        bundleSku,
        title: bundleTitle,
        priceMinor: Math.round(parseFloat(bundlePrice || "0") * 100),
        components,
      }),
    });
    if (res.ok) {
      setBundleModalOpen(false);
      setBundleSku("");
      setBundleTitle("");
      fetchCatalog();
    }
  }

  const columns: Column<ProductItem>[] = [
    {
      key: "title",
      header: "Product Title",
      sortable: true,
      render: (row) => (
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-zinc-100 text-black font-bold text-[10px]">
            {row.title.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <span className="font-semibold text-black block">{row.title}</span>
            <span className="text-[11px] text-zinc-500 font-mono">{row.sku}</span>
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (row) => <StatusPill status={row.status === "active" ? "ok" : "low"} type="stock" />,
    },
    {
      key: "vendor",
      header: "Vendor",
      sortable: true,
    },
    {
      key: "priceMinor",
      header: "Price",
      sortable: true,
      render: (row) => (
        <span className="font-mono font-medium">
          {MoneyMath.format({ amount: row.priceMinor, currency: "USD" })}
        </span>
      ),
    },
    {
      key: "margin",
      header: "Gross Margin",
      sortable: true,
      render: (row) => {
        const bp = MoneyMath.calculateMarginBasisPoints(
          { amount: row.priceMinor, currency: "USD" },
          { amount: row.costMinor, currency: "USD" }
        );
        const marginPct = (bp / 100).toFixed(1);
        const isNegative = bp < 0;
        return (
          <span
            className={`font-mono text-xs font-semibold ${isNegative ? "text-red-600" : "text-green-600"}`}
          >
            {marginPct}%
          </span>
        );
      },
    },
    {
      key: "available",
      header: "Available Stock",
      sortable: true,
      render: (row) => (
        <div className="font-mono">
          <span className="font-semibold text-black">{row.available}</span>
          <span className="text-[10px] text-zinc-500 ml-1">
            ({row.onHand} on hand, {row.committed} com.)
          </span>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 bg-white text-black">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-200 pb-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-orange-600">
            Catalog &amp; Kits
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-black">
            Product Catalog &amp; Bundles
          </h1>
          <p className="text-xs text-zinc-600">
            Manage single SKUs, component kits with real-time bundle availability, and smart
            spreadsheet imports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setImportModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-bold text-black hover:bg-zinc-50 transition-colors"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Smart CSV Import</span>
          </button>

          <button
            onClick={() => setBundleModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-bold text-black hover:bg-zinc-50 transition-colors"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>New Bundle / Kit</span>
          </button>

          <button
            onClick={() => setAddProductOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-black px-3.5 py-2 text-xs font-bold text-white hover:bg-zinc-800 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Product</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-zinc-200 pb-2 text-xs">
        <button
          onClick={() => setActiveTab("products")}
          className={`rounded-lg px-3 py-1.5 font-bold ${
            activeTab === "products"
              ? "bg-black text-white"
              : "bg-white text-zinc-600 border border-zinc-200"
          }`}
        >
          Single SKUs ({products.length})
        </button>
        <button
          onClick={() => setActiveTab("bundles")}
          className={`rounded-lg px-3 py-1.5 font-bold ${
            activeTab === "bundles"
              ? "bg-black text-white"
              : "bg-white text-zinc-600 border border-zinc-200"
          }`}
        >
          Bundles &amp; Kits ({bundles.length})
        </button>
      </div>

      {activeTab === "products" ? (
        <DataTable
          data={products}
          columns={columns}
          searchPlaceholder="Filter products by title or SKU..."
          searchKey="title"
          bulkActions={[
            {
              label: "Bulk Archive",
              action: async (rows) => {
                try {
                  const res = await fetch("/api/products", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      action: "archive",
                      ids: rows.map((r) => r.id),
                    }),
                  });
                  if (res.ok) {
                    await fetchCatalog();
                  }
                } catch {}
              },
              destructive: true,
            },
          ]}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {bundles.map((b) => (
            <div
              key={b.id}
              className="rounded-xl border border-zinc-200 bg-white p-5 space-y-3 shadow-sm"
            >
              <div className="flex items-start justify-between">
                <div>
                  <span className="font-mono text-[11px] font-bold text-orange-600">
                    {b.bundle_sku}
                  </span>
                  <h3 className="text-sm font-bold text-black">{b.title}</h3>
                </div>
                <span className="rounded-full border border-green-300 px-2.5 py-0.5 text-[11px] font-mono font-bold text-green-700">
                  {b.availableBundles} Build Capacity
                </span>
              </div>

              <div className="border-t border-zinc-100 pt-2.5 space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Bill of Materials
                </span>
                {b.components.map((c) => (
                  <div key={c.sku} className="flex items-center justify-between text-xs font-mono">
                    <span className="text-black">{c.sku}</span>
                    <span className="font-bold text-zinc-700">&times;{c.qtyPerBundle} per kit</span>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-zinc-100 flex items-center justify-between text-xs">
                <span className="text-zinc-500">Bundle Price:</span>
                <span className="font-mono font-bold text-black">
                  {MoneyMath.format({ amount: b.price_minor, currency: "USD" })}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Smart CSV Import Modal */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <div className="flex items-center gap-2 font-bold text-sm">
                <FileSpreadsheet className="h-4 w-4 text-black" />
                <span>Smart CSV Importer &amp; Auto-Mapper</span>
              </div>
              <button
                onClick={() => setImportModalOpen(false)}
                className="text-zinc-500 hover:text-black"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-600">
              Paste exports from Shopify, Amazon, or Excel (e.g. headers like{" "}
              <code>Item Code, Product Name, Selling Price, Unit Cost, Qty, Brand</code>). Columns
              auto-map cleanly!
            </p>

            <form onSubmit={handleImportSubmit} className="space-y-3">
              <textarea
                rows={6}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={
                  "Item Code,Product Name,Selling Price,Unit Cost,Qty,Brand\nSHIRT-01,Classic Shirt,29.99,10.00,50,Acme"
                }
                required
                className="w-full font-mono text-xs rounded-lg border border-zinc-300 bg-white p-3 text-black focus:outline-none focus:border-black"
              />

              {csvAnalysis && csvAnalysis.mappedColumns.length > 0 && (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-[11px] space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-black">
                    <Sparkles className="h-3.5 w-3.5 text-orange-600" />
                    <span>Auto-Detected Mapping ({csvAnalysis.rowsDetected} rows ready)</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {csvAnalysis.mappedColumns.map((col) => (
                      <span
                        key={col}
                        className="rounded border border-zinc-300 bg-white px-2 py-0.5 font-mono text-[10px]"
                      >
                        {col}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {importStatus && (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 text-xs font-semibold">
                  {importStatus}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(false)}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-bold text-black"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-black px-4 py-1.5 text-xs font-bold text-white"
                >
                  Process Import
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Single Product Modal */}
      {addProductOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <span className="font-bold text-sm">Add New Product SKU</span>
              <button
                onClick={() => setAddProductOpen(false)}
                className="text-zinc-500 hover:text-black"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateProduct} className="space-y-3 text-xs">
              <input
                required
                placeholder="Product Title (e.g. Merino Crewneck Sweater)"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  placeholder="SKU (e.g. SWTR-BLK-M)"
                  value={newSku}
                  onChange={(e) => setNewSku(e.target.value)}
                  className="rounded-lg border border-zinc-300 px-3 py-2 font-mono"
                />
                <input
                  placeholder="Vendor"
                  value={newVendor}
                  onChange={(e) => setNewVendor(e.target.value)}
                  className="rounded-lg border border-zinc-300 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-[10px] font-bold text-zinc-500">Price ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-zinc-500">Cost ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={newCost}
                    onChange={(e) => setNewCost(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-zinc-500">Initial Stock</label>
                  <input
                    type="number"
                    value={newStock}
                    onChange={(e) => setNewStock(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-2.5 py-2 font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddProductOpen(false)}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-black px-4 py-1.5 font-bold text-white"
                >
                  Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Bundle Modal */}
      {bundleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <div className="flex items-center gap-2 font-bold text-sm">
                <PackageCheck className="h-4 w-4" />
                <span>Create Product Bundle / Kit</span>
              </div>
              <button
                onClick={() => setBundleModalOpen(false)}
                className="text-zinc-500 hover:text-black"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateBundle} className="space-y-3 text-xs">
              <input
                required
                placeholder="Bundle Title (e.g. Weekend Travel Kit)"
                value={bundleTitle}
                onChange={(e) => setBundleTitle(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  placeholder="Bundle SKU (e.g. KIT-WKND)"
                  value={bundleSku}
                  onChange={(e) => setBundleSku(e.target.value)}
                  className="rounded-lg border border-zinc-300 px-3 py-2 font-mono"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Bundle Price ($)"
                  value={bundlePrice}
                  onChange={(e) => setBundlePrice(e.target.value)}
                  className="rounded-lg border border-zinc-300 px-3 py-2 font-mono"
                />
              </div>
              <div className="space-y-2 border-t border-zinc-100 pt-2">
                <span className="font-bold text-zinc-600 block">Component SKUs</span>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    required
                    placeholder="Component 1 SKU"
                    value={comp1Sku}
                    onChange={(e) => setComp1Sku(e.target.value)}
                    className="col-span-2 rounded-lg border border-zinc-300 px-2.5 py-1.5 font-mono"
                  />
                  <input
                    type="number"
                    min="1"
                    value={comp1Qty}
                    onChange={(e) => setComp1Qty(e.target.value)}
                    className="rounded-lg border border-zinc-300 px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    placeholder="Component 2 SKU (optional)"
                    value={comp2Sku}
                    onChange={(e) => setComp2Sku(e.target.value)}
                    className="col-span-2 rounded-lg border border-zinc-300 px-2.5 py-1.5 font-mono"
                  />
                  <input
                    type="number"
                    min="1"
                    value={comp2Qty}
                    onChange={(e) => setComp2Qty(e.target.value)}
                    className="rounded-lg border border-zinc-300 px-2.5 py-1.5 font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBundleModalOpen(false)}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-black px-4 py-1.5 font-bold text-white"
                >
                  Create Bundle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
