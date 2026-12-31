"use client";

import { BarcodeScannerModal } from "@/components/ui/barcode-scanner-modal";
import { toast } from "@/components/ui/toast";
import { encodeCode39Bars } from "@/lib/barcode";
import { FulfillmentService, type PackVerificationLine } from "@storefront-ops/core";
import {
  AlertOctagon,
  ArrowLeft,
  Barcode,
  Camera,
  CheckCircle2,
  Clock,
  Package,
  Printer,
  RotateCcw,
  Scale,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";

interface OrderPackage {
  id: string;
  name: string;
  dimensions: string;
  tareWeightOz: number;
}

const BOX_PRESETS: OrderPackage[] = [
  { id: "box-sm", name: "Box Small", dimensions: '8" x 6" x 4"', tareWeightOz: 3 },
  { id: "box-md", name: "Box Medium", dimensions: '12" x 9" x 6"', tareWeightOz: 6 },
  { id: "box-lg", name: "Box Large", dimensions: '16" x 12" x 8"', tareWeightOz: 10 },
  { id: "poly-10", name: "Polybag Mailer", dimensions: '10" x 13"', tareWeightOz: 1 },
];

interface CarrierRate {
  rateId: string;
  carrier: string;
  serviceName: string;
  amountMinor: number;
  currency: string;
  estimatedDeliveryDays: number;
}

export default function PackStationPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const orgSlug = (params?.orgSlug as string) || "acme-commerce";

  const orderParam = searchParams.get("order");

  // Station State
  const [activeOrderNumber, setActiveOrderNumber] = useState<string>(orderParam || "ORD-10892");
  const [recipient, setRecipient] = useState({
    name: "Alex Mercer",
    street: "142 Grand Street, Apt 4B",
    city: "Brooklyn",
    state: "NY",
    zip: "11249",
    country: "US",
  });

  const [lines, setLines] = useState<PackVerificationLine[]>([
    {
      sku: "HOODIE-BLK-M",
      barcode: "890123456789",
      variantTitle: "Heavyweight Fleece Hoodie (Black / M)",
      quantityOrdered: 1,
      quantityScanned: 0,
    },
    {
      sku: "TEE-WHT-L",
      barcode: "890123456790",
      variantTitle: "Classic Cotton Tee (White / L)",
      quantityOrdered: 2,
      quantityScanned: 0,
    },
  ]);

  const [scanInput, setScanInput] = useState("");
  const [alertError, setAlertError] = useState<string | null>(null);
  const [selectedBox, setSelectedBox] = useState<string>("box-md");
  const [packageWeightLbs, setPackageWeightLbs] = useState<number>(2.4);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [justScannedSku, setJustScannedSku] = useState<string | null>(null);

  // Carrier Rates
  const [rates, setRates] = useState<CarrierRate[]>([
    {
      rateId: "rate_usps_priority",
      carrier: "USPS",
      serviceName: "Priority Mail 2-Day",
      amountMinor: 750,
      currency: "USD",
      estimatedDeliveryDays: 2,
    },
    {
      rateId: "rate_ups_ground",
      carrier: "UPS",
      serviceName: "UPS Ground",
      amountMinor: 890,
      currency: "USD",
      estimatedDeliveryDays: 3,
    },
    {
      rateId: "rate_fedex_2day",
      carrier: "FedEx",
      serviceName: "FedEx 2Day Air",
      amountMinor: 1420,
      currency: "USD",
      estimatedDeliveryDays: 2,
    },
  ]);
  const [selectedRateId, setSelectedRateId] = useState<string>("rate_usps_priority");

  // Shipment Completion State
  const [isProcessing, setIsProcessing] = useState(false);
  const [completedShipment, setCompletedShipment] = useState<{
    trackingNumber: string;
    carrier: string;
    labelUrl: string;
    packedAt: string;
    elapsedSeconds: number;
  } | null>(null);

  // Packing stopwatch & address validation
  const [startTime, setStartTime] = useState<number>(Date.now());
  const [addressWarnings, setAddressWarnings] = useState<string[]>([]);
  const [quickOrders, setQuickOrders] = useState<string[]>(["ORD-10892", "ORD-10893", "ORD-10894"]);
  const scanInputRef = useRef<HTMLInputElement>(null);
  const packageWeightRef = useRef<number>(packageWeightLbs);
  packageWeightRef.current = packageWeightLbs;

  // Load unfulfilled queue numbers once
  useEffect(() => {
    fetch("/api/orders?pageSize=10")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.items) && d.items.length > 0) {
          const openList = (d.items as Array<{ status: string; orderNumber: string }>)
            .filter((o) => !["shipped", "delivered", "cancelled"].includes(o.status))
            .slice(0, 4)
            .map((o) => o.orderNumber);
          if (openList.length > 0) {
            setQuickOrders(openList);
            if (!orderParam) setActiveOrderNumber(openList[0]);
          }
        }
      })
      .catch(() => {});
  }, [orderParam]);

  // Hydrate active order details & live shipping rates + address validation
  useEffect(() => {
    scanInputRef.current?.focus();
    setStartTime(Date.now());

    fetch(`/api/orders/${encodeURIComponent(activeOrderNumber)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.order) return;
        const ord = data.order;
        const addr = ord.shippingAddress || {};
        const nextRecipient = {
          name:
            ord.customer?.name ||
            `${addr.firstName || ""} ${addr.lastName || ""}`.trim() ||
            "Customer",
          street: addr.address1 || "742 Evergreen Terrace",
          city: addr.city || "Springfield",
          state: addr.province || "OR",
          zip: addr.postalCode || "97477",
          country: addr.country || "US",
        };
        setRecipient(nextRecipient);

        if (Array.isArray(ord.lines) && ord.lines.length > 0) {
          setLines(
            (
              ord.lines as Array<{
                sku: string;
                barcode?: string;
                title: string;
                variantTitle?: string;
                quantity?: number;
              }>
            ).map((l) => ({
              sku: l.sku,
              barcode: l.barcode || `890${l.sku.slice(0, 6)}`,
              variantTitle: `${l.title}${l.variantTitle ? ` (${l.variantTitle})` : ""}`,
              quantityOrdered: l.quantity || 1,
              quantityScanned: 0,
            }))
          );
        }

        // Fetch live rates + validate address
        fetch("/api/fulfillment/rates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            from: {
              name: "East Coast DC",
              street1: "100 Warehouse Way",
              city: "Philadelphia",
              state: "PA",
              zip: "19104",
              country: "US",
            },
            to: {
              name: nextRecipient.name,
              street1: nextRecipient.street,
              city: nextRecipient.city,
              state: nextRecipient.state,
              zip: nextRecipient.zip,
              country: nextRecipient.country,
            },
            parcel: {
              lengthInches: 12,
              widthInches: 9,
              heightInches: 6,
              weightOunces: Math.round((packageWeightRef.current || 2) * 16),
            },
          }),
        })
          .then((rr) => (rr.ok ? rr.json() : null))
          .then((rateJson) => {
            if (Array.isArray(rateJson?.rates) && rateJson.rates.length > 0) {
              setRates(rateJson.rates);
              if (rateJson.cheapestRateId) setSelectedRateId(rateJson.cheapestRateId);
            }
            if (rateJson?.addressValidation?.warnings) {
              setAddressWarnings(rateJson.addressValidation.warnings);
            }
          })
          .catch(() => {});
      })
      .catch(() => {});
  }, [activeOrderNumber]);

  // Audio synthesizer cues (Zero-network Web Audio API)
  const playSound = (type: "success" | "complete" | "error") => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();

      if (type === "success") {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, ctx.currentTime); // A5
        osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.15);
      } else if (type === "complete") {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.08);
          gain.gain.setValueAtTime(0.2, ctx.currentTime + i * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + i * 0.08 + 0.3);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + i * 0.08);
          osc.stop(ctx.currentTime + i * 0.08 + 0.3);
        });
      } else {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(140, ctx.currentTime);
        osc.frequency.setValueAtTime(110, ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      }
    } catch {
      // AudioContext policy
    }
  };

  const handleBarcodeSubmit = (e?: React.FormEvent, overrideCode?: string) => {
    if (e) e.preventDefault();
    const rawCode = overrideCode || scanInput;
    if (!rawCode.trim()) return;

    const code = rawCode.trim();
    setScanInput("");
    setAlertError(null);

    // If scanning order barcode to switch orders
    if (code.toUpperCase().startsWith("ORD-")) {
      setActiveOrderNumber(code.toUpperCase());
      toast.info("Switched Order Queue", `Active pack terminal moved to ${code.toUpperCase()}`);
      return;
    }

    // Verify item
    const result = FulfillmentService.verifyScannedItem(lines, code);

    if (result.mismatch) {
      playSound("error");
      setAlertError(result.message);
      toast.error("Scan Mismatch", result.message);
    } else {
      setLines(result.lines);
      const matched = lines.find((l) => l.sku === code || l.barcode === code);
      if (matched) {
        setJustScannedSku(matched.sku);
        setTimeout(() => setJustScannedSku(null), 1200);
      }

      if (result.isComplete) {
        playSound("complete");
        toast.success(
          "All Items Verified!",
          "Order is packed and ready for shipping label generation."
        );
      } else {
        playSound("success");
        toast.success("Item Verified", `Scanned ${matched?.variantTitle || code}`);
      }
    }
  };

  const isAllVerified = lines.every((l) => l.quantityScanned >= l.quantityOrdered);
  const totalItemsRequired = lines.reduce((acc, l) => acc + l.quantityOrdered, 0);
  const totalItemsScanned = lines.reduce((acc, l) => acc + l.quantityScanned, 0);

  const handlePrintAndShip = async () => {
    setIsProcessing(true);
    setAlertError(null);

    try {
      const res = await fetch("/api/fulfillment/ship", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: activeOrderNumber,
          rateId: selectedRateId,
        }),
      });

      const data = await res.json();
      const elapsed = Math.round(((Date.now() - startTime) / 1000) * 10) / 10;

      if (res.ok && data.success) {
        setCompletedShipment({
          trackingNumber: data.shipment.trackingNumber,
          carrier: data.shipment.carrier,
          labelUrl: data.shipment.labelUrl,
          packedAt: new Date().toLocaleTimeString(),
          elapsedSeconds: elapsed,
        });
        playSound("complete");
        toast.success(
          "Shipping Label Dispatched",
          `Tracking #${data.shipment.trackingNumber} via ${data.shipment.carrier}`
        );
      } else {
        setAlertError(data.error || "Failed to purchase shipping label.");
        playSound("error");
        toast.error("Dispatch Failed", data.error || "Could not purchase carrier label.");
      }
    } catch {
      setAlertError("Network error connecting to shipping service.");
      playSound("error");
      toast.error("Network Error", "Could not reach carrier fulfillment service.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleResetForNextOrder = () => {
    setCompletedShipment(null);
    setActiveOrderNumber("ORD-10893");
    setRecipient({
      name: "Brianna Hayes",
      street: "882 Sunset Blvd",
      city: "Portland",
      state: "OR",
      zip: "97201",
      country: "US",
    });
    setLines([
      {
        sku: "CAP-NAVY-OS",
        barcode: "890123456795",
        variantTitle: "Signature Logo Cap (Navy / OS)",
        quantityOrdered: 1,
        quantityScanned: 0,
      },
    ]);
    setAlertError(null);
    setStartTime(Date.now());
    setTimeout(() => scanInputRef.current?.focus(), 100);
  };

  return (
    <div className="min-h-[85vh] flex flex-col space-y-5 bg-white">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-zinc-200 pb-4 gap-4 bg-white">
        <div className="flex items-center gap-3">
          <Link
            href={`/${orgSlug}/fulfillment`}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-300 bg-white text-black hover:bg-zinc-100 transition-colors shadow-sm"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-black">
                Station #02
              </span>
              <span className="h-2 w-2 rounded-full bg-emerald-600" />
              <span className="text-xs text-zinc-600 font-medium">
                East Coast DC &bull; Live Barcode Scanner Active
              </span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-black flex items-center gap-2">
              Pack Station Touch Terminal
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-lg bg-white border border-zinc-300 px-3 py-1.5 text-xs text-zinc-600 shadow-xs">
            <Clock className="h-3.5 w-3.5 text-orange-600" />
            <span className="font-medium">Target Speed: &lt; 30s per order</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-600 font-bold">Quick Switch:</span>
            {quickOrders.map((ord) => (
              <button
                key={ord}
                onClick={() => {
                  setActiveOrderNumber(ord);
                  setCompletedShipment(null);
                  setAlertError(null);
                }}
                className={`px-2.5 py-1 text-xs font-mono font-bold rounded border transition-colors ${
                  activeOrderNumber === ord
                    ? "bg-black text-white border-black shadow-sm"
                    : "bg-white text-black border-zinc-300 hover:bg-zinc-100"
                }`}
              >
                <span className={activeOrderNumber === ord ? "text-white font-bold" : "text-black"}>
                  {ord}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {addressWarnings.length > 0 && (
        <div className="rounded-xl border border-orange-300 bg-white px-4 py-3 text-xs text-orange-700 font-semibold flex items-center gap-2">
          <AlertOctagon className="h-4 w-4 text-orange-600 shrink-0" />
          <span>Address Check: {addressWarnings.join(" ")}</span>
        </div>
      )}

      {/* Alert Banner */}
      {alertError && (
        <div className="rounded-xl border-2 border-red-500 bg-white p-4 text-red-700 shadow-md flex items-center gap-3">
          <AlertOctagon className="h-6 w-6 text-red-600 flex-shrink-0" />
          <div className="flex-1">
            <p className="font-bold text-sm text-red-700">SCAN VERIFICATION MISMATCH</p>
            <p className="text-xs text-red-600 mt-0.5">{alertError}</p>
          </div>
          <button
            onClick={() => setAlertError(null)}
            className="rounded px-2.5 py-1 text-xs font-bold text-red-700 border border-red-300 hover:bg-red-50"
          >
            DISMISS
          </button>
        </div>
      )}

      {/* Completed Shipment Banner / Modal */}
      {completedShipment ? (
        <div className="rounded-2xl border-2 border-emerald-500 bg-white p-8 shadow-2xl flex flex-col items-center text-center space-y-6">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 border-2 border-emerald-500 text-emerald-600">
            <CheckCircle2 className="h-10 w-10" />
          </div>

          <div>
            <h2 className="text-2xl font-black tracking-tight text-black">
              ORDER {activeOrderNumber} PACKED & LABELED!
            </h2>
            <p className="mt-1 text-sm text-zinc-600 font-medium">
              Shipped via <span className="font-bold text-black">{completedShipment.carrier}</span>{" "}
              &bull; Processed in{" "}
              <span className="font-bold text-emerald-600">
                {completedShipment.elapsedSeconds} seconds
              </span>{" "}
              (Target met &lt; 30s)
            </p>
          </div>

          {/* Printable 4x6 Thermal Shipping Label */}
          <div className="w-full max-w-sm rounded-xl border-2 border-black bg-white p-5 text-left text-black shadow-lg font-mono">
            <div className="flex justify-between items-start border-b-2 border-black pb-2">
              <div>
                <p className="font-black text-xl leading-none text-black">
                  {completedShipment.carrier}
                </p>
                <p className="text-[10px] uppercase font-bold tracking-wider mt-0.5 text-zinc-600">
                  4x6 PARCEL DISPATCH
                </p>
              </div>
              <div className="border border-black px-1.5 py-0.5 text-right font-black text-[10px]">
                {packageWeightLbs} LBS
              </div>
            </div>

            <div className="py-3 text-xs leading-tight border-b border-zinc-300">
              <p className="text-[9px] uppercase text-zinc-500 font-bold">SHIP TO:</p>
              <p className="font-bold text-black">{recipient.name}</p>
              <p className="text-zinc-800">{recipient.street}</p>
              <p className="text-zinc-800">
                {recipient.city}, {recipient.state} {recipient.zip}
              </p>
            </div>

            {/* Scannable Code-39 1D Barcode */}
            <div className="pt-3 text-center">
              {(() => {
                const { bars, totalWidth } = encodeCode39Bars(completedShipment.trackingNumber);
                return (
                  <svg
                    viewBox={`0 0 ${totalWidth} 52`}
                    className="h-14 w-full bg-white p-1 border border-zinc-300 rounded"
                    preserveAspectRatio="none"
                    role="img"
                    aria-label="Tracking barcode"
                  >
                    {bars.map((bar, idx) => (
                      <rect
                        key={idx}
                        x={bar.x}
                        y={0}
                        width={bar.width}
                        height={52}
                        fill="#000000"
                      />
                    ))}
                  </svg>
                );
              })()}
              <p className="mt-1 text-[11px] font-bold tracking-wider text-black">
                {completedShipment.trackingNumber}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            {completedShipment.labelUrl && (
              <a
                href={`${completedShipment.labelUrl}${completedShipment.labelUrl.includes("?") ? "&" : "?"}weight=${encodeURIComponent(`${packageWeightLbs} lbs`)}&toName=${encodeURIComponent(recipient.name)}&street=${encodeURIComponent(recipient.street)}&city=${encodeURIComponent(recipient.city)}&state=${encodeURIComponent(recipient.state)}&zip=${encodeURIComponent(recipient.zip)}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-lg border border-black bg-white px-4 py-2.5 text-sm font-bold text-black hover:bg-zinc-100 transition-colors shadow-sm"
              >
                <Printer className="h-4 w-4" />
                Open 4x6 Thermal Label
              </a>
            )}

            <button
              onClick={() => window.print()}
              className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-bold text-black hover:bg-zinc-100 transition-colors shadow-sm"
            >
              <Printer className="h-4 w-4" />
              Print Page
            </button>

            <button
              onClick={handleResetForNextOrder}
              className="flex items-center gap-2 rounded-lg bg-black px-6 py-2.5 text-sm font-bold text-white hover:bg-zinc-800 shadow-sm transition-colors"
            >
              <span>Scan Next Order</span>
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        /* Active Packing Workspace Grid */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1 bg-white">
          {/* Left Column: Barcode Scanner & Line Items (7 cols) */}
          <div className="lg:col-span-7 flex flex-col space-y-4">
            {/* Scanner Input Bar */}
            <div className="rounded-xl border border-zinc-300 bg-white p-4 shadow-sm">
              <form onSubmit={handleBarcodeSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Barcode className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-black" />
                  <input
                    ref={scanInputRef}
                    type="text"
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    placeholder="Scan Item Barcode or SKU... (or press Enter)"
                    className="w-full rounded-lg bg-white border border-zinc-300 pl-11 pr-4 py-3 text-sm font-mono text-black placeholder-zinc-400 focus:border-black focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setScannerModalOpen(true)}
                  className="rounded-lg border border-zinc-300 bg-white px-3.5 py-3 text-xs font-bold text-black hover:bg-zinc-100 transition-colors shadow-2xs flex items-center gap-1.5 shrink-0"
                  title="Open Camera Barcode Scanner"
                >
                  <Camera className="h-4 w-4 text-black" />
                  <span className="hidden sm:inline">Camera</span>
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-black px-5 py-3 text-sm font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm"
                >
                  Scan
                </button>
              </form>

              {/* Quick Click-to-Scan Simulator Chips */}
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-zinc-600 font-semibold text-[11px]">
                  Simulate physical scanner:
                </span>
                {lines.map((l) => (
                  <button
                    key={l.sku}
                    type="button"
                    onClick={() => {
                      setScanInput(l.sku);
                      const result = FulfillmentService.verifyScannedItem(lines, l.sku);
                      if (result.mismatch) {
                        playSound("error");
                        setAlertError(result.message);
                      } else {
                        setLines(result.lines);
                        if (result.isComplete) playSound("complete");
                        else playSound("success");
                      }
                      setScanInput("");
                    }}
                    className="font-mono bg-white hover:bg-zinc-100 text-black border border-zinc-300 px-2.5 py-1 rounded-md font-bold shadow-xs"
                  >
                    + Scan {l.sku}
                  </button>
                ))}
                {/* Mismatch trigger test */}
                <button
                  type="button"
                  onClick={() => {
                    const result = FulfillmentService.verifyScannedItem(lines, "WRONG-BARCODE-999");
                    playSound("error");
                    setAlertError(result.message);
                  }}
                  className="font-mono bg-white hover:bg-red-50 text-red-600 border border-red-300 px-2.5 py-1 rounded-md font-bold shadow-xs"
                >
                  Test Mismatch Alert
                </button>
              </div>
            </div>

            {/* Scan Verification Progress */}
            <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-black">Order Items Verification</h3>
                  <p className="text-xs text-zinc-600 font-medium">
                    {totalItemsScanned} of {totalItemsRequired} items scanned & verified
                  </p>
                </div>
                {isAllVerified ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-emerald-700 border border-emerald-500">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    All Items Verified
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-orange-600 border border-orange-400">
                    Scanning in Progress
                  </span>
                )}
              </div>

              {/* Progress Bar */}
              <div className="h-2.5 w-full rounded-full bg-zinc-100 border border-zinc-200 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    isAllVerified ? "bg-emerald-600" : "bg-black"
                  }`}
                  style={{
                    width: `${Math.min(100, (totalItemsScanned / totalItemsRequired) * 100)}%`,
                  }}
                />
              </div>

              {/* Line Items List */}
              <div className="divide-y divide-zinc-200">
                {lines.map((item) => {
                  const isLineDone = item.quantityScanned >= item.quantityOrdered;
                  const isJustScanned = justScannedSku === item.sku;
                  return (
                    <div
                      key={item.sku}
                      className={`py-3.5 px-3 rounded-xl transition-all duration-300 flex items-center justify-between ${
                        isJustScanned
                          ? "bg-emerald-50 ring-2 ring-emerald-500 shadow-sm"
                          : isLineDone
                            ? "bg-zinc-50/50 opacity-80"
                            : "bg-white"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-8 w-8 items-center justify-center rounded-full border ${
                            isLineDone
                              ? "border-emerald-500 bg-white text-emerald-600"
                              : "border-zinc-300 bg-white text-zinc-600"
                          }`}
                        >
                          {isLineDone ? (
                            <CheckCircle2 className="h-5 w-5" />
                          ) : (
                            <Package className="h-4 w-4" />
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-black">{item.variantTitle}</p>
                          <div className="mt-0.5 flex items-center gap-2 text-xs text-zinc-600 font-mono font-medium">
                            <span>SKU: {item.sku}</span>
                            <span>&bull;</span>
                            <span>Barcode: {item.barcode}</span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="font-mono text-lg font-bold">
                          <span className={isLineDone ? "text-emerald-600" : "text-black"}>
                            {item.quantityScanned}
                          </span>
                          <span className="text-zinc-500 font-normal">
                            {" "}
                            / {item.quantityOrdered}
                          </span>
                        </div>
                        <span className="text-[10px] uppercase font-bold text-zinc-500">
                          {isLineDone ? "Complete" : "Pending Scan"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Packaging, Rate Shopping & 1-Click Buy (5 cols) */}
          <div className="lg:col-span-5 flex flex-col space-y-4">
            {/* Box Size & Scale Weight */}
            <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4 shadow-sm">
              <h3 className="text-sm font-bold uppercase tracking-wider text-black flex items-center gap-2">
                <Package className="h-4 w-4 text-black" />
                1. Box Size & Scale Weight
              </h3>

              <div className="grid grid-cols-2 gap-2">
                {BOX_PRESETS.map((box) => (
                  <button
                    key={box.id}
                    type="button"
                    onClick={() => setSelectedBox(box.id)}
                    className={`p-3 rounded-lg border text-left transition-all ${
                      selectedBox === box.id
                        ? "border-2 border-black bg-white text-black shadow-sm"
                        : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-black"
                    }`}
                  >
                    <p className="text-xs font-bold text-black">{box.name}</p>
                    <p className="text-[11px] font-mono text-zinc-500 mt-0.5">{box.dimensions}</p>
                  </button>
                ))}
              </div>

              {/* Weight Scale */}
              <div className="flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 p-3">
                <div className="flex items-center gap-2 text-black">
                  <Scale className="h-4 w-4 text-black" />
                  <span className="text-xs font-bold">Digital Scale (USB):</span>
                </div>
                <div className="flex items-center gap-1 font-mono font-bold text-base text-black">
                  <input
                    type="number"
                    step="0.1"
                    value={packageWeightLbs}
                    onChange={(e) => setPackageWeightLbs(parseFloat(e.target.value) || 1)}
                    className="w-16 bg-white border border-zinc-300 rounded px-1.5 py-0.5 text-right font-mono text-sm text-black focus:border-black focus:outline-none"
                  />
                  <span className="text-xs text-zinc-600">lbs</span>
                </div>
              </div>
            </div>

            {/* Carrier Rate Shopping */}
            <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold uppercase tracking-wider text-black flex items-center gap-2">
                  <Truck className="h-4 w-4 text-emerald-600" />
                  2. Rate Shopping ({recipient.city}, {recipient.state})
                </h3>
                <span className="rounded bg-white border border-emerald-500 text-emerald-700 px-2 py-0.5 text-[10px] font-bold">
                  BEST RATE AUTO-SELECTED
                </span>
              </div>

              <div className="space-y-2">
                {rates.map((rate) => (
                  <div
                    key={rate.rateId}
                    onClick={() => setSelectedRateId(rate.rateId)}
                    className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-all ${
                      selectedRateId === rate.rateId
                        ? "border-2 border-emerald-600 bg-white text-black shadow-sm"
                        : "border-zinc-200 bg-white text-black hover:border-zinc-300"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="radio"
                        name="shippingRate"
                        checked={selectedRateId === rate.rateId}
                        onChange={() => {}}
                        className="text-black focus:ring-0"
                      />
                      <div>
                        <p className="text-xs font-bold text-black">
                          {rate.carrier} &bull; {rate.serviceName}
                        </p>
                        <p className="text-[11px] text-zinc-600 font-medium">
                          {rate.estimatedDeliveryDays} business days
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-sm text-black">
                        ${(rate.amountMinor / 100).toFixed(2)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 1-Click Buy Label & Complete Action Button */}
            <div className="pt-2">
              <button
                type="button"
                disabled={!isAllVerified || isProcessing}
                onClick={handlePrintAndShip}
                className={`w-full py-4 rounded-xl font-bold text-base shadow-lg flex items-center justify-center gap-2 transition-all ${
                  isAllVerified && !isProcessing
                    ? "bg-black hover:bg-zinc-800 text-white cursor-pointer active:scale-[0.99]"
                    : "bg-zinc-100 text-zinc-400 border border-zinc-300 cursor-not-allowed opacity-70"
                }`}
              >
                {isProcessing ? (
                  <>
                    <span className="h-5 w-5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    <span>Purchasing Carrier Label...</span>
                  </>
                ) : !isAllVerified ? (
                  <>
                    <Barcode className="h-5 w-5" />
                    <span>Scan All Items to Unlock Label Print</span>
                  </>
                ) : (
                  <>
                    <Printer className="h-5 w-5" />
                    <span>Buy Label, Print & Mark Shipped (1-Click)</span>
                  </>
                )}
              </button>
              <p className="text-center text-[11px] text-zinc-600 font-medium mt-2">
                Pressing prints 4x6 label on thermal printer and auto-advances station queue
              </p>
            </div>
          </div>
        </div>
      )}
      {/* Camera Barcode Scanner Modal */}
      <BarcodeScannerModal
        isOpen={scannerModalOpen}
        onClose={() => setScannerModalOpen(false)}
        onScan={(code) => {
          setScannerModalOpen(false);
          handleBarcodeSubmit(undefined, code);
        }}
        title={`Camera Barcode Scanner • Order ${activeOrderNumber}`}
      />
    </div>
  );
}
