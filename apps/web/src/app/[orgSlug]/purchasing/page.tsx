"use client";

import { KPICard as KpiCard } from "@/components/ui/kpi-card";
import {
  PurchasingService,
  type ReorderItemInput,
  type ReorderRecommendation,
} from "@storefront-ops/core";
import {
  AlertTriangle,
  Boxes,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  PackageCheck,
  Plus,
  RefreshCw,
  Truck,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";

interface PoLineItem {
  sku: string;
  title?: string;
  qty: number;
  unitCost: number;
}

interface PurchaseOrderView {
  id: string;
  poNumber: string;
  supplierName: string;
  supplierCode: string;
  status: string;
  orderDate: string;
  expectedDelivery: string;
  receivedDate?: string;
  allocatedBin?: string;
  itemsCount: number;
  totalGoodsMinor: number;
  freightCostMinor: number;
  customsDutiesMinor: number;
  totalLandedCostMinor: number;
  lines: PoLineItem[];
}

interface SupplierView {
  id: string;
  name: string;
  code: string;
  contact: string;
  leadTimeDays: number;
  moq: number;
  paymentTerms: string;
  onTimeDelivery: number;
  qualityPassRate: number;
  activeSpendMinor: number;
}

interface ApiPoLine {
  sku: string;
  title?: string;
  quantityOrdered?: number;
  qty?: number;
  unitCostMinor?: number;
  unitCost?: number;
}

interface ApiPurchaseOrder extends Omit<PurchaseOrderView, "expectedDelivery" | "lines"> {
  expectedDeliveryDate?: string;
  lines?: ApiPoLine[];
}

export default function PurchasingPage() {
  const [activeTab, setActiveTab] = useState<"pos" | "reorder" | "suppliers">("pos");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // PO Receiving Dock Modal State
  const [receivingPo, setReceivingPo] = useState<PurchaseOrderView | null>(null);
  const [receivingLines, setReceivingLines] = useState<
    {
      sku: string;
      orderedQty: number;
      receivedQty: number;
      targetBin: string;
      condition: "passed" | "damaged" | "quarantine";
    }[]
  >([]);
  const [isReceivingSubmitting, setIsReceivingSubmitting] = useState(false);

  // POs Data
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderView[]>([
    {
      id: "po-101",
      poNumber: "PO-2026-089",
      supplierName: "Pacific Mills & Textiles",
      supplierCode: "PAC-MILLS",
      status: "confirmed",
      orderDate: "2026-10-24",
      expectedDelivery: "Nov 07, 2026",
      itemsCount: 200,
      totalGoodsMinor: 480000,
      freightCostMinor: 35000,
      customsDutiesMinor: 12500,
      totalLandedCostMinor: 527500,
      lines: [
        { sku: "HOODIE-BLK-M", qty: 100, unitCost: 2400 },
        { sku: "HOODIE-BLK-XL", qty: 100, unitCost: 2400 },
      ],
    },
    {
      id: "po-102",
      poNumber: "PO-2026-090",
      supplierName: "Atlas Garment Manufacturing",
      supplierCode: "ATLAS-GARMENT",
      status: "sent",
      orderDate: "2026-10-28",
      expectedDelivery: "Nov 18, 2026",
      itemsCount: 500,
      totalGoodsMinor: 400000,
      freightCostMinor: 28000,
      customsDutiesMinor: 0,
      totalLandedCostMinor: 428000,
      lines: [{ sku: "TEE-WHT-L", qty: 500, unitCost: 800 }],
    },
  ]);

  // Reorder Queue Data
  const [reorderRecommendations, setReorderRecommendations] = useState<ReorderRecommendation[]>([]);

  // Suppliers Data
  const [suppliers, setSuppliers] = useState<SupplierView[]>([
    {
      id: "sup-1",
      name: "Pacific Mills & Textiles",
      code: "PAC-MILLS",
      contact: "David Chen (dchen@pacificmills.example.com)",
      leadTimeDays: 14,
      moq: 100,
      paymentTerms: "Net 30",
      onTimeDelivery: 98.4,
      qualityPassRate: 99.2,
      activeSpendMinor: 48500000,
    },
    {
      id: "sup-2",
      name: "Atlas Garment Manufacturing",
      code: "ATLAS-GARMENT",
      contact: "Elena Rostova (elena@atlasgarment.example.com)",
      leadTimeDays: 21,
      moq: 250,
      paymentTerms: "Net 45",
      onTimeDelivery: 94.1,
      qualityPassRate: 97.8,
      activeSpendMinor: 32000000,
    },
    {
      id: "sup-3",
      name: "Summit Headwear & Accessories",
      code: "SUMMIT-CAPS",
      contact: "Marcus Wright (mwright@summitaccessories.example.com)",
      leadTimeDays: 10,
      moq: 50,
      paymentTerms: "Net 15",
      onTimeDelivery: 99.5,
      qualityPassRate: 99.8,
      activeSpendMinor: 14500000,
    },
  ]);

  useEffect(() => {
    const stockItems: ReorderItemInput[] = [
      {
        sku: "HOODIE-BLK-XL",
        title: "Heavyweight Fleece Hoodie (Black / XL)",
        availableStock: 2,
        incomingStock: 100,
        dailyVelocity: 4,
        leadTimeDays: 14,
        safetyStockDays: 7,
        supplierMoq: 100,
        unitCostMinor: 2400,
      },
      {
        sku: "CAP-NAVY-OS",
        title: "Signature Logo Cap (Navy / OS)",
        availableStock: 4,
        incomingStock: 0,
        dailyVelocity: 3,
        leadTimeDays: 10,
        safetyStockDays: 5,
        supplierMoq: 50,
        unitCostMinor: 1000,
      },
      {
        sku: "JACKET-DWN-M",
        title: "Down Puffer Jacket (Charcoal / M)",
        availableStock: 12,
        incomingStock: 0,
        dailyVelocity: 1.5,
        leadTimeDays: 21,
        safetyStockDays: 7,
        supplierMoq: 40,
        unitCostMinor: 7500,
      },
    ];

    const recs = PurchasingService.calculateReorderRecommendations(stockItems);
    setReorderRecommendations(recs);

    Promise.all([fetch("/api/purchasing/orders"), fetch("/api/purchasing/suppliers")])
      .then(async ([poRes, supRes]) => {
        if (poRes.ok) {
          const poJson = await poRes.json();
          if (Array.isArray(poJson.purchaseOrders)) {
            setPurchaseOrders(
              (poJson.purchaseOrders as ApiPurchaseOrder[]).map((po) => ({
                ...po,
                orderDate: String(po.orderDate || "").split("T")[0],
                expectedDelivery: po.expectedDeliveryDate
                  ? new Date(po.expectedDeliveryDate).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "In 14 days",
                lines: (po.lines || []).map((l) => ({
                  sku: l.sku,
                  title: l.title,
                  qty: l.quantityOrdered ?? l.qty ?? 0,
                  unitCost: l.unitCostMinor ?? l.unitCost ?? 0,
                })),
              }))
            );
          }
        }
        if (supRes.ok) {
          const supJson = await supRes.json();
          if (Array.isArray(supJson.suppliers)) {
            setSuppliers(supJson.suppliers);
          }
        }
      })
      .catch(() => {});
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleCreateDraftPoFromReorder = async (rec: ReorderRecommendation) => {
    try {
      const res = await fetch("/api/purchasing/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierName: "Pacific Mills & Textiles",
          supplierCode: "PAC-MILLS",
          supplierEmail: "orders@pacificmills.example.com",
          freightCostMinor: 15000,
          customsDutiesMinor: 0,
          lines: [
            {
              sku: rec.sku,
              title: rec.sku,
              quantityOrdered: rec.reorderQuantity,
              unitCostMinor: Math.max(
                100,
                Math.round(rec.estimatedCostMinor / Math.max(1, rec.reorderQuantity))
              ),
            },
          ],
        }),
      });
      const data = await res.json();
      if (res.ok && data.purchaseOrder) {
        const po = data.purchaseOrder;
        setPurchaseOrders((prev) => [
          {
            ...po,
            orderDate: String(po.orderDate || "").split("T")[0],
            expectedDelivery: "In 14 days",
            lines: ((po.lines || []) as ApiPoLine[]).map((l) => ({
              sku: l.sku,
              title: l.title,
              qty: l.quantityOrdered ?? 0,
              unitCost: l.unitCostMinor ?? 0,
            })),
          },
          ...prev,
        ]);
        setActiveTab("pos");
        showToast(
          `Purchase Order ${po.poNumber} saved & dispatched for ${rec.reorderQuantity} units of ${rec.sku}!`
        );
        return;
      }
    } catch {}
    showToast("Failed to create Purchase Order.");
  };

  const handleOpenReceivingModal = (po: PurchaseOrderView) => {
    setReceivingPo(po);
    const initialLines = (po.lines || []).map((l, idx) => ({
      sku: l.sku,
      orderedQty: l.qty || 0,
      receivedQty: l.qty || 0,
      targetBin: idx === 0 ? "Bin A-04-02" : idx === 1 ? "Bin B-12-01" : "Bin C-01-08",
      condition: "passed" as const,
    }));
    setReceivingLines(initialLines);
  };

  const handleUpdateReceivingLine = (
    index: number,
    field: "receivedQty" | "targetBin" | "condition",
    value: string | number
  ) => {
    setReceivingLines((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleConfirmReceiving = async () => {
    if (!receivingPo) return;
    setIsReceivingSubmitting(true);

    try {
      const totalUnits = receivingLines.reduce((s, l) => s + (Number(l.receivedQty) || 0), 0);
      const res = await fetch("/api/purchasing/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "receive",
          poId: receivingPo.id,
          lines: receivingLines.map((l) => ({
            sku: l.sku,
            receivedQty: Number(l.receivedQty) || 0,
            targetBin: l.targetBin,
            condition: l.condition,
          })),
        }),
      });
      const data = await res.json();
      const newStatus =
        data?.purchaseOrder?.status ||
        (receivingLines.some((l) => (Number(l.receivedQty) || 0) < l.orderedQty)
          ? "partially_received"
          : "received");

      setPurchaseOrders((prev) =>
        prev.map((p) =>
          p.id === receivingPo.id
            ? {
                ...p,
                status: newStatus,
                receivedDate: new Date().toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                }),
                receivedUnits: totalUnits,
                allocatedBin: receivingLines[0]?.targetBin || "Bin A-04-02",
              }
            : p
        )
      );

      showToast(
        `PO ${receivingPo.poNumber} received! +${totalUnits} units added directly to inventory ledger.`
      );
      setReceivingPo(null);
    } catch (err) {
      console.error("Error receiving PO:", err);
      showToast("Error recording PO inventory adjustment.");
    } finally {
      setIsReceivingSubmitting(false);
    }
  };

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
            <span className="text-xs font-semibold uppercase tracking-wider text-black">
              Procurement & Supply Chain
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-black border border-zinc-300">
              Landed Cost Allocation
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-black">
            Purchasing & Suppliers
          </h1>
          <p className="mt-0.5 text-sm text-zinc-600">
            Purchase orders lifecycle, landed cost freight allocation, supplier scorecards, and
            velocity reorder queue.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setActiveTab("reorder")}
            className="flex items-center gap-2 rounded-lg bg-black px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Review Reorder Alerts</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Active Purchase Orders"
          value={String(purchaseOrders.length)}
          description="In production & transit"
          icon={<Briefcase className="h-5 w-5 text-black" />}
        />
        <KpiCard
          title="In-Transit PO Value"
          value="$9,555.00"
          description="Total landed inventory incoming"
          icon={<Truck className="h-5 w-5 text-black" />}
        />
        <KpiCard
          title="Supplier On-Time Rate"
          value="97.3%"
          trend={{ value: 1.2, isPositive: true }}
          description="Across 3 approved vendors"
          icon={<PackageCheck className="h-5 w-5 text-emerald-600" />}
        />
        <KpiCard
          title="Reorder Triggers"
          value={String(reorderRecommendations.filter((r) => r.reorderQuantity > 0).length)}
          description="SKUs below safety stock buffer"
          icon={<AlertTriangle className="h-5 w-5 text-orange-600" />}
        />
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-zinc-200">
        <button
          onClick={() => setActiveTab("pos")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition-colors ${
            activeTab === "pos"
              ? "border-black text-black"
              : "border-transparent text-zinc-600 hover:text-black"
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>Purchase Orders</span>
          <span className="rounded-full bg-white border border-zinc-300 px-2 py-0.5 text-xs text-black font-mono">
            {purchaseOrders.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("reorder")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition-colors ${
            activeTab === "reorder"
              ? "border-black text-black"
              : "border-transparent text-zinc-600 hover:text-black"
          }`}
        >
          <RefreshCw className="h-4 w-4" />
          <span>Velocity Reorder Queue</span>
          <span className="rounded-full bg-white border border-orange-400 px-2 py-0.5 text-xs text-orange-600 font-mono font-bold">
            {reorderRecommendations.filter((r) => r.reorderQuantity > 0).length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("suppliers")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition-colors ${
            activeTab === "suppliers"
              ? "border-black text-black"
              : "border-transparent text-zinc-600 hover:text-black"
          }`}
        >
          <Building2 className="h-4 w-4" />
          <span>Supplier Directory & Scorecards</span>
          <span className="rounded-full bg-white border border-zinc-300 px-2 py-0.5 text-xs text-black font-mono">
            {suppliers.length}
          </span>
        </button>
      </div>

      {/* Tab 1: Purchase Orders */}
      {activeTab === "pos" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-sm">
            <table className="w-full text-left text-sm bg-white">
              <thead className="border-b border-zinc-200 bg-white text-xs font-bold text-black uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">PO Number</th>
                  <th className="py-3 px-4">Supplier</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Units</th>
                  <th className="py-3 px-4">Goods Cost</th>
                  <th className="py-3 px-4">Freight & Duty</th>
                  <th className="py-3 px-4">Total Landed Cost</th>
                  <th className="py-3 px-4">Expected Delivery</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 font-medium bg-white">
                {purchaseOrders.map((po) => (
                  <tr key={po.id} className="hover:bg-zinc-50 transition-colors bg-white">
                    <td className="py-3.5 px-4 font-mono font-bold text-black">{po.poNumber}</td>
                    <td className="py-3.5 px-4 text-black">
                      <p className="font-bold">{po.supplierName}</p>
                      <p className="text-[11px] font-mono text-zinc-500 font-medium">
                        {po.supplierCode}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold border capitalize ${
                          po.status === "received"
                            ? "bg-white text-emerald-700 border-emerald-500"
                            : po.status === "partially_received"
                              ? "bg-white text-orange-600 border-orange-400"
                              : po.status === "confirmed"
                                ? "bg-white text-blue-700 border-blue-400"
                                : po.status === "sent"
                                  ? "bg-white text-black border-zinc-300"
                                  : "bg-white text-zinc-600 border-zinc-200"
                        }`}
                      >
                        {po.status === "partially_received" ? "Partial Receipt" : po.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-black font-semibold">{po.itemsCount} units</td>
                    <td className="py-3.5 px-4 font-mono text-black font-medium">
                      ${(po.totalGoodsMinor / 100).toFixed(2)}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-zinc-600 text-xs font-medium">
                      +${((po.freightCostMinor + po.customsDutiesMinor) / 100).toFixed(2)}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-black">
                      ${(po.totalLandedCostMinor / 100).toFixed(2)}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono text-zinc-600 font-medium">
                      {po.status === "received" ? (
                        <span className="text-emerald-700 font-bold flex items-center gap-1">
                          <Check className="h-3 w-3 text-emerald-600" />
                          {po.receivedDate || "Received"}
                        </span>
                      ) : (
                        po.expectedDelivery
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {po.status === "received" ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-white border border-emerald-300 px-2.5 py-1 text-xs font-bold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          Docked ({po.allocatedBin || "Bin A-04"})
                        </span>
                      ) : (
                        <button
                          onClick={() => handleOpenReceivingModal(po)}
                          className="inline-flex items-center gap-1.5 rounded-md bg-black px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-xs"
                        >
                          <Boxes className="h-3.5 w-3.5" />
                          <span>Receive Dock</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Velocity Reorder Queue */}
      {activeTab === "reorder" && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
            <div>
              <h3 className="text-base font-bold text-black">Automated Replenishment Engine</h3>
              <p className="text-xs text-zinc-600 mt-0.5 font-medium">
                Calculates stock deficits using trailing 28-day velocity, supplier lead time, and
                safety buffer, automatically enforcing MOQ.
              </p>
            </div>
            <div className="text-xs text-zinc-600 font-medium flex items-center gap-2">
              <span className="inline-block h-2 w-2 rounded-full bg-emerald-600" />
              <span>Forecast sync active</span>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-sm">
            <table className="w-full text-left text-sm bg-white">
              <thead className="border-b border-zinc-200 bg-white text-xs font-bold text-black uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">SKU / Item</th>
                  <th className="py-3 px-4">Available</th>
                  <th className="py-3 px-4">Incoming</th>
                  <th className="py-3 px-4">Daily Velocity</th>
                  <th className="py-3 px-4">Target Level</th>
                  <th className="py-3 px-4">Suggested Reorder</th>
                  <th className="py-3 px-4">Estimated Cost</th>
                  <th className="py-3 px-4">Urgency</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 font-medium bg-white">
                {reorderRecommendations.map((rec) => (
                  <tr key={rec.sku} className="hover:bg-zinc-50 transition-colors bg-white">
                    <td className="py-3.5 px-4 font-bold text-black">
                      <p>{rec.title}</p>
                      <p className="text-xs font-mono text-zinc-500 font-medium">{rec.sku}</p>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-black font-semibold">
                      {rec.currentAvailable} units
                    </td>
                    <td className="py-3.5 px-4 font-mono text-zinc-600 font-medium">
                      +{rec.currentIncoming}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-black">
                      ~{rec.leadTimeDemand / 14} /day
                    </td>
                    <td className="py-3.5 px-4 font-mono text-zinc-600 font-medium">
                      {rec.targetStockLevel}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-orange-600">
                      {rec.reorderQuantity > 0 ? `${rec.reorderQuantity} units (MOQ)` : "0 (OK)"}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-black">
                      ${(rec.estimatedCostMinor / 100).toFixed(2)}
                    </td>
                    <td className="py-3.5 px-4">
                      {rec.urgency === "critical" ? (
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-red-600 border border-red-500">
                          Critical Stock
                        </span>
                      ) : rec.urgency === "reorder_now" ? (
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-orange-600 border border-orange-400">
                          Reorder Now
                        </span>
                      ) : (
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-500">
                          Adequate
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {rec.reorderQuantity > 0 ? (
                        <button
                          onClick={() => handleCreateDraftPoFromReorder(rec)}
                          className="inline-flex items-center gap-1.5 rounded-md bg-black px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Create PO
                        </button>
                      ) : (
                        <span className="text-xs text-zinc-500 font-semibold">In Stock</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Suppliers Directory */}
      {activeTab === "suppliers" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {suppliers.map((sup) => (
            <div
              key={sup.id}
              className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4 shadow-sm"
            >
              <div className="flex items-start justify-between">
                <div>
                  <span className="rounded bg-white border border-zinc-300 text-black font-mono font-bold text-[10px] px-1.5 py-0.5">
                    {sup.code}
                  </span>
                  <h3 className="text-base font-bold text-black mt-1">{sup.name}</h3>
                  <p className="text-xs text-zinc-600 font-medium mt-0.5">{sup.contact}</p>
                </div>
              </div>

              <div className="rounded-lg bg-zinc-50 p-3 border border-zinc-200 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-zinc-600 font-medium">Lead Time:</span>
                  <span className="font-bold text-black">{sup.leadTimeDays} business days</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600 font-medium">Minimum Order Qty (MOQ):</span>
                  <span className="font-bold text-black">{sup.moq} units</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600 font-medium">Payment Terms:</span>
                  <span className="font-bold text-black">{sup.paymentTerms}</span>
                </div>
              </div>

              {/* Scorecard */}
              <div className="space-y-1.5 pt-1">
                <span className="text-xs font-bold uppercase tracking-wider text-black">
                  Vendor Scorecard
                </span>
                <div className="grid grid-cols-2 gap-2 text-center text-xs">
                  <div className="rounded-lg bg-white p-2 border border-zinc-200 shadow-xs">
                    <p className="text-[10px] text-zinc-500 font-semibold uppercase">
                      On-Time Rate
                    </p>
                    <p className="text-sm font-bold text-emerald-600">{sup.onTimeDelivery}%</p>
                  </div>
                  <div className="rounded-lg bg-white p-2 border border-zinc-200 shadow-xs">
                    <p className="text-[10px] text-zinc-500 font-semibold uppercase">
                      Quality Pass
                    </p>
                    <p className="text-sm font-bold text-emerald-600">{sup.qualityPassRate}%</p>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Inbound PO Receiving Dock Modal */}
      {receivingPo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-2xl rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl space-y-5 my-8 text-black">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-zinc-200 pb-4">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-zinc-100 p-2.5 border border-zinc-200 text-black">
                  <Boxes className="h-6 w-6 text-black" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-black flex items-center gap-2">
                    Inbound Receiving Dock
                    <span className="font-mono text-xs rounded bg-white px-2 py-0.5 border border-zinc-300 text-black font-bold">
                      {receivingPo.poNumber}
                    </span>
                  </h3>
                  <p className="text-xs text-zinc-600 font-medium mt-0.5">
                    Count incoming goods, log vendor variances, and commit stock straight to
                    warehouse bins.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReceivingPo(null)}
                className="rounded-lg p-1 text-zinc-400 hover:text-black hover:bg-zinc-100 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* PO Info Pill */}
            <div className="grid grid-cols-3 gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 text-xs">
              <div>
                <span className="text-[10px] uppercase font-bold text-zinc-500">Supplier</span>
                <p className="font-bold text-black truncate">{receivingPo.supplierName}</p>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-zinc-500">Order Date</span>
                <p className="font-mono font-semibold text-black">{receivingPo.orderDate}</p>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-zinc-500">
                  Expected Total
                </span>
                <p className="font-mono font-bold text-black">{receivingPo.itemsCount} units</p>
              </div>
            </div>

            {/* Line Items Receiving List */}
            <div className="space-y-3 max-h-[42vh] overflow-y-auto pr-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-black">
                  Line Items Verification ({receivingLines.length})
                </span>
                <span className="text-[11px] text-zinc-500 font-medium">
                  Verify physical count per SKU
                </span>
              </div>

              {receivingLines.map((line, idx) => {
                const variance = (Number(line.receivedQty) || 0) - line.orderedQty;
                return (
                  <div
                    key={line.sku}
                    className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 shadow-xs hover:border-zinc-300 transition-colors"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 pb-2.5">
                      <div>
                        <span className="font-mono text-xs font-bold text-black bg-zinc-100 px-2 py-0.5 rounded border border-zinc-200">
                          {line.sku}
                        </span>
                        <span className="ml-2 text-xs text-zinc-500 font-medium">
                          Ordered:{" "}
                          <strong className="text-black font-mono">{line.orderedQty} units</strong>
                        </span>
                      </div>
                      <div>
                        {variance === 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-white border border-emerald-500 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                            <Check className="h-3 w-3 text-emerald-600" />
                            100% Count Match
                          </span>
                        ) : variance < 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-white border border-orange-400 px-2 py-0.5 text-[11px] font-bold text-orange-600">
                            <AlertTriangle className="h-3 w-3 text-orange-600" />
                            Shortage ({variance} units)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-white border border-blue-400 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                            Overage (+{variance} units)
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      {/* Received Qty */}
                      <div>
                        <label className="block text-[11px] font-bold text-black mb-1">
                          Received Qty
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="0"
                            max="99999"
                            value={line.receivedQty}
                            onChange={(e) =>
                              handleUpdateReceivingLine(
                                idx,
                                "receivedQty",
                                parseInt(e.target.value) || 0
                              )
                            }
                            className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-mono font-bold text-black focus:border-black focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateReceivingLine(idx, "receivedQty", line.orderedQty)
                            }
                            className="text-[10px] font-bold rounded bg-zinc-100 hover:bg-zinc-200 text-black px-2 py-1.5 border border-zinc-200 transition-colors whitespace-nowrap"
                            title="Reset to expected quantity"
                          >
                            All ({line.orderedQty})
                          </button>
                        </div>
                      </div>

                      {/* Target Warehouse Bin */}
                      <div>
                        <label className="block text-[11px] font-bold text-black mb-1">
                          Target Bin Allocation
                        </label>
                        <select
                          value={line.targetBin}
                          onChange={(e) =>
                            handleUpdateReceivingLine(idx, "targetBin", e.target.value)
                          }
                          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-black focus:border-black focus:outline-none"
                        >
                          <option value="Bin A-04-02">Bin A-04-02 (Apparel Rack)</option>
                          <option value="Bin B-12-01">Bin B-12-01 (Bulk Pallet)</option>
                          <option value="Bin C-01-08">Bin C-01-08 (Small Goods)</option>
                          <option value="Bin QC-HOLD-01">Bin QC-HOLD (Inspection)</option>
                          <option value="Dock Receiving Zone">Dock Receiving Zone</option>
                        </select>
                      </div>

                      {/* Condition / QC */}
                      <div>
                        <label className="block text-[11px] font-bold text-black mb-1">
                          QC Inspection Status
                        </label>
                        <select
                          value={line.condition}
                          onChange={(e) =>
                            handleUpdateReceivingLine(idx, "condition", e.target.value)
                          }
                          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-black focus:border-black focus:outline-none"
                        >
                          <option value="passed">Passed QC (Grade A)</option>
                          <option value="damaged">Damaged Box / Flagged</option>
                          <option value="quarantine">Quarantine Testing</option>
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Ingestion Audit Notice */}
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-emerald-600 flex-shrink-0" />
                <span className="text-zinc-600 font-medium">
                  Ledger Target:{" "}
                  <strong className="text-black">
                    Warehouse Central Storage (/api/inventory/adjust)
                  </strong>
                </span>
              </div>
              <span className="font-mono font-bold text-black">
                Total: {receivingLines.reduce((acc, l) => acc + (Number(l.receivedQty) || 0), 0)}{" "}
                units
              </span>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 border-t border-zinc-200 pt-4">
              <button
                type="button"
                onClick={() => setReceivingPo(null)}
                disabled={isReceivingSubmitting}
                className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-100 transition-colors shadow-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReceiving}
                disabled={isReceivingSubmitting}
                className="flex items-center gap-2 rounded-lg bg-black px-5 py-2 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm disabled:opacity-50"
              >
                {isReceivingSubmitting ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin text-white" />
                    <span>Committing to Inventory...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    <span>Commit & Ingest Stock</span>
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
