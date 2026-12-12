"use client";

import { toast } from "@/components/ui/toast";
import { MoneyMath, OrderEngine } from "@storefront-ops/core";
import {
  AlertCircle,
  ArrowLeft,
  Boxes,
  Loader2,
  Package,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  User,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import React, { useEffect, useState } from "react";

interface FormLine {
  sku: string;
  variantTitle: string;
  quantity: number;
  unitPriceMinor: number;
  availableStock?: number;
}

interface CatalogProduct {
  id: string;
  title: string;
  sku: string;
  priceMinor: number;
  available: number;
}

interface CustomerOption {
  id: string;
  name: string;
  email: string;
  segment?: string;
  address?: {
    street1: string;
    city: string;
    zip: string;
    country: string;
  };
}

const TAX_PRESETS = [
  { label: "NY State (8.25%)", basisPoints: 825 },
  { label: "CA State (7.25%)", basisPoints: 725 },
  { label: "FL State (6.00%)", basisPoints: 600 },
  { label: "TX State (6.25%)", basisPoints: 625 },
  { label: "Tax Exempt / Wholesale (0%)", basisPoints: 0 },
];

export default function CreateOrderPage() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const orgSlug = (params?.orgSlug as string) || "acme-commerce";
  const preselectedCustomerId = searchParams.get("customer");

  // Customer State
  const [customerName, setCustomerName] = useState("Sarah Jenkins");
  const [customerEmail, setCustomerEmail] = useState("sarah.j@example.com");
  const [address1, setAddress1] = useState("100 Broadway");
  const [city, setCity] = useState("New York");
  const [postalCode, setPostalCode] = useState("10001");
  const [country, setCountry] = useState("US");
  const [customerSegment, setCustomerSegment] = useState<string | null>("Champions");

  // Customer Autocomplete Data
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [customerSearchQuery, setCustomerSearchQuery] = useState("");
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);

  // Catalog Products Data
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [productSearchQuery, setProductSearchQuery] = useState("");

  // Order Lines
  const [lines, setLines] = useState<FormLine[]>([
    {
      sku: "HOODIE-BLK-M",
      variantTitle: "Heavyweight Fleece Hoodie (Black / M)",
      quantity: 1,
      unitPriceMinor: 8500,
      availableStock: 8,
    },
    {
      sku: "TEE-WHT-L",
      variantTitle: "Classic Cotton Tee (White / L)",
      quantity: 2,
      unitPriceMinor: 3500,
      availableStock: 150,
    },
  ]);

  // Pricing & B2B/Routing adjustments
  const [discountMinor, setDiscountMinor] = useState(1000); // $10.00 discount
  const [shippingMinor, setShippingMinor] = useState(750); // $7.50 shipping
  const [taxBasisPoints, setTaxBasisPoints] = useState(825); // 8.25% default
  const [locationName, setLocationName] = useState("East Coast DC");
  const [paymentTerms, setPaymentTerms] = useState<"due_on_receipt" | "net_15" | "net_30">(
    "due_on_receipt"
  );
  const [warehouses, setWarehouses] = useState<string[]>(["East Coast DC", "West Coast Hub"]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch catalog, bundles, warehouses & customer data on mount
  useEffect(() => {
    Promise.all([
      fetch("/api/products?pageSize=50").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/inventory/locations-bundles").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([prodData, lbData]) => {
        const merged: CatalogProduct[] = [];
        if (prodData?.items) {
          for (const it of prodData.items) {
            merged.push({
              id: it.id,
              title: it.title,
              sku: it.sku,
              priceMinor: it.priceMinor || 3500,
              available: it.available ?? 25,
            });
          }
        }
        if (Array.isArray(lbData?.bundles)) {
          for (const b of lbData.bundles) {
            merged.push({
              id: b.id,
              title: `[BUNDLE] ${b.title}`,
              sku: b.bundle_sku,
              priceMinor: b.price_minor || 9900,
              available: b.availableBundles ?? 0,
            });
          }
        }
        if (merged.length > 0) setCatalog(merged);
        if (Array.isArray(lbData?.locations) && lbData.locations.length > 0) {
          setWarehouses((lbData.locations as Array<{ name: string }>).map((l) => l.name));
          setLocationName(lbData.locations[0].name);
        }
      })
      .catch(() => {});

    // 2. Fetch customers
    fetch("/api/customers")
      .then((r) => r.json())
      .then((data) => {
        if (data.customers) {
          const list: CustomerOption[] = (
            data.customers as Array<{
              id: string;
              firstName?: string;
              lastName?: string;
              email: string;
              rfm?: { segment?: string };
              addresses?: Array<{
                street1: string;
                city: string;
                zip: string;
                country: string;
              }>;
            }>
          ).map((c) => ({
            id: c.id,
            name: `${c.firstName || ""} ${c.lastName || ""}`.trim() || c.email,
            email: c.email,
            segment: c.rfm?.segment || "Active Customer",
            address: c.addresses?.[0]
              ? {
                  street1: c.addresses[0].street1,
                  city: c.addresses[0].city,
                  zip: c.addresses[0].zip,
                  country: c.addresses[0].country,
                }
              : undefined,
          }));
          setCustomers(list);

          // If preselected via query parameter
          if (preselectedCustomerId) {
            const matched = list.find((c) => c.id === preselectedCustomerId);
            if (matched) {
              selectCustomer(matched);
            }
          }
        }
      })
      .catch(() => {});
  }, [preselectedCustomerId]);

  function selectCustomer(cust: CustomerOption) {
    setCustomerName(cust.name);
    setCustomerEmail(cust.email);
    setCustomerSegment(cust.segment || null);
    if (cust.address) {
      setAddress1(cust.address.street1);
      setCity(cust.address.city);
      setPostalCode(cust.address.zip);
      setCountry(cust.address.country || "US");
    }
    setCustomerDropdownOpen(false);
    setCustomerSearchQuery("");
    toast.info("Customer Selected", `Auto-filled destination address for ${cust.name}`);
  }

  function addProductToOrder(product: CatalogProduct) {
    setLines((prev) => {
      // If already in lines, increment quantity
      const existingIdx = prev.findIndex((l) => l.sku === product.sku);
      if (existingIdx >= 0) {
        return prev.map((l, i) => (i === existingIdx ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          sku: product.sku,
          variantTitle: product.title,
          quantity: 1,
          unitPriceMinor: product.priceMinor,
          availableStock: product.available,
        },
      ];
    });
    setProductPickerOpen(false);
    setProductSearchQuery("");
    toast.success("Product Added", `Added ${product.title} to order lines.`);
  }

  function removeLine(idx: number) {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateLine(idx: number, field: keyof FormLine, value: unknown) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, [field]: value } : l)));
  }

  // Compute live totals
  const totals = OrderEngine.calculateTotals(lines, discountMinor, shippingMinor, taxBasisPoints);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (lines.length === 0) {
      setError("Order must contain at least one line item.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const idempotencyKey = `manual_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey,
          customerName,
          customerEmail,
          channel:
            paymentTerms === "due_on_receipt"
              ? "Phone / Manual Sales Order"
              : `B2B Wholesale (${paymentTerms.toUpperCase()})`,
          locationName,
          paymentTerms,
          lines,
          discountMinor,
          shippingMinor,
          taxBasisPoints,
          shippingAddress: { address1, city, postalCode, country },
          billingAddress: { address1, city, postalCode, country },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create order");
      }

      toast.success(
        "Manual Order Created!",
        `Order #${data.order?.orderNumber || "ORD-NEW"} placed with immediate inventory reservation.`
      );
      router.push(`/${orgSlug}/orders`);
    } catch (err: unknown) {
      const e = err as Error;
      setError(e.message);
      toast.error("Failed to Place Order", e.message);
    } finally {
      setLoading(false);
    }
  }

  const filteredCustomers = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(customerSearchQuery.toLowerCase()) ||
      c.email.toLowerCase().includes(customerSearchQuery.toLowerCase())
  );

  const filteredCatalog = catalog.filter(
    (p) =>
      p.title.toLowerCase().includes(productSearchQuery.toLowerCase()) ||
      p.sku.toLowerCase().includes(productSearchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6 w-full pb-12 bg-white text-black select-none">
      {/* Top Header */}
      <div className="flex items-center justify-between border-b border-black/[0.08] pb-4 bg-white">
        <div className="flex items-center gap-3">
          <Link
            href={`/${orgSlug}/orders`}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-black hover:bg-zinc-50 transition-colors shadow-2xs"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-orange-600">
                Manual Order Intake
              </span>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                Live Stock Reservation Active
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-black mt-0.5">
              Create Manual Order
            </h1>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/70 p-4 text-xs text-rose-700 shadow-2xs">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span className="font-semibold">{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Customer & Line Items (2 cols) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Customer CRM Lookup Card */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between border-b border-black/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-black" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-black">
                  Customer &amp; Shipping Destination
                </h2>
              </div>
              {customerSegment && (
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                  ● {customerSegment}
                </span>
              )}
            </div>

            {/* Quick Customer Search Autocomplete */}
            <div className="relative">
              <label className="block text-[11px] font-bold text-zinc-500 uppercase tracking-wider mb-1.5">
                Quick-Select Existing Customer (CRM)
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
                <input
                  type="text"
                  placeholder="Type to search CRM customers by name or email..."
                  value={customerSearchQuery}
                  onChange={(e) => {
                    setCustomerSearchQuery(e.target.value);
                    setCustomerDropdownOpen(true);
                  }}
                  onFocus={() => setCustomerDropdownOpen(true)}
                  className="w-full rounded-xl border border-black/[0.08] bg-zinc-50/60 pl-9 pr-4 py-2 text-xs font-medium text-black placeholder:text-zinc-400 focus:outline-none focus:border-black/30 focus:bg-white transition-all shadow-2xs"
                />
              </div>

              {customerDropdownOpen && filteredCustomers.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 rounded-xl border border-black/10 bg-white p-1 shadow-xl z-20 max-h-52 overflow-y-auto divide-y divide-black/[0.04]">
                  {filteredCustomers.map((cust) => (
                    <button
                      key={cust.id}
                      type="button"
                      onClick={() => selectCustomer(cust)}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-zinc-100 transition-colors"
                    >
                      <div>
                        <span className="font-bold text-xs text-black block">{cust.name}</span>
                        <span className="text-[11px] text-zinc-500">{cust.email}</span>
                      </div>
                      <span className="text-[10px] font-mono font-bold text-zinc-600 bg-zinc-100 px-2 py-0.5 rounded">
                        {cust.segment}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <div className="space-y-1">
                <label className="font-bold text-black">Customer Full Name</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  required
                  className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-black focus:outline-none focus:border-black/30 shadow-2xs font-medium"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-black">Email Address</label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  required
                  className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-black focus:outline-none focus:border-black/30 shadow-2xs font-medium"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label className="font-bold text-black">Street Address</label>
                <input
                  type="text"
                  value={address1}
                  onChange={(e) => setAddress1(e.target.value)}
                  required
                  className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-black focus:outline-none focus:border-black/30 shadow-2xs font-medium"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-black">City</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  required
                  className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-black focus:outline-none focus:border-black/30 shadow-2xs font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="font-bold text-black">Postal Code</label>
                  <input
                    type="text"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    required
                    className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 font-mono text-black focus:outline-none focus:border-black/30 shadow-2xs font-medium"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-black">Country</label>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    required
                    className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 font-mono text-black focus:outline-none focus:border-black/30 shadow-2xs font-medium"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Line Items Card with Real Catalog Picker */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between border-b border-black/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-black" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-black">
                  Line Items ({lines.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setProductPickerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-black px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-2xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add from Catalog</span>
              </button>
            </div>

            {/* Line Items List */}
            <div className="divide-y divide-black/[0.06] text-xs">
              {lines.map((line, idx) => (
                <div key={idx} className="flex items-center gap-3 py-3.5">
                  <div className="flex-1 space-y-1">
                    <span className="font-bold text-black block">{line.variantTitle}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-zinc-500 font-semibold">
                        SKU: {line.sku}
                      </span>
                      {line.availableStock !== undefined && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.2 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                          {line.availableStock} in stock
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="w-16">
                    <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-0.5">
                      Qty
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={line.quantity}
                      onChange={(e) =>
                        updateLine(idx, "quantity", parseInt(e.target.value, 10) || 1)
                      }
                      className="w-full rounded-xl border border-black/[0.08] bg-zinc-50 px-2 py-1.5 font-mono font-bold text-center text-black"
                    />
                  </div>

                  <div className="w-24">
                    <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-0.5">
                      Unit Price
                    </label>
                    <div className="font-mono font-bold text-black text-xs py-1.5">
                      ${(line.unitPriceMinor / 100).toFixed(2)}
                    </div>
                  </div>

                  <div className="w-24 text-right pt-4 font-mono font-black text-sm text-black">
                    {MoneyMath.format({
                      amount: line.quantity * line.unitPriceMinor,
                      currency: "USD",
                    })}
                  </div>

                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeLine(idx)}
                      className="rounded-lg p-1.5 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition-colors mt-3"
                      title="Remove Item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Pricing & Submit */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-4 shadow-2xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-black border-b border-black/[0.06] pb-3">
              Payment &amp; Financial Summary
            </h2>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between text-zinc-600 font-medium">
                <span>Subtotal ({lines.reduce((s, l) => s + l.quantity, 0)} items)</span>
                <span className="font-mono font-bold text-black">
                  {MoneyMath.format({ amount: totals.subtotalMinor, currency: "USD" })}
                </span>
              </div>

              {/* Discount Input */}
              <div className="flex justify-between items-center text-zinc-600 font-medium">
                <span>Order Discount ($)</span>
                <input
                  type="number"
                  step="0.01"
                  value={(discountMinor / 100).toFixed(2)}
                  onChange={(e) =>
                    setDiscountMinor(Math.round(parseFloat(e.target.value || "0") * 100))
                  }
                  className="w-20 text-right font-mono font-bold rounded-lg border border-black/[0.08] bg-zinc-50 px-2 py-1 text-xs text-black"
                />
              </div>

              {/* Shipping Rate Input */}
              <div className="flex justify-between items-center text-zinc-600 font-medium">
                <span>Shipping Fee ($)</span>
                <input
                  type="number"
                  step="0.01"
                  value={(shippingMinor / 100).toFixed(2)}
                  onChange={(e) =>
                    setShippingMinor(Math.round(parseFloat(e.target.value || "0") * 100))
                  }
                  className="w-20 text-right font-mono font-bold rounded-lg border border-black/[0.08] bg-zinc-50 px-2 py-1 text-xs text-black"
                />
              </div>

              {/* Tax Rate Preset Selector */}
              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between text-zinc-600 font-medium">
                  <span>Sales Tax</span>
                  <span className="font-mono font-bold text-black">
                    {MoneyMath.format({ amount: totals.taxMinor, currency: "USD" })}
                  </span>
                </div>
                <select
                  value={taxBasisPoints}
                  onChange={(e) => setTaxBasisPoints(parseInt(e.target.value, 10))}
                  className="w-full rounded-xl border border-black/[0.08] bg-zinc-50 px-2.5 py-1.5 text-[11px] font-semibold text-black focus:outline-none"
                >
                  {TAX_PRESETS.map((t) => (
                    <option key={t.basisPoints} value={t.basisPoints}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Fulfillment Warehouse & B2B Payment Terms */}
              <div className="grid grid-cols-1 gap-2.5 pt-2 border-t border-black/[0.06]">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                    Route to Warehouse
                  </label>
                  <select
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    className="w-full rounded-xl border border-black/[0.08] bg-zinc-50 px-2.5 py-1.5 text-[11px] font-semibold text-black focus:outline-none"
                  >
                    {warehouses.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                    Payment Terms (D2C / B2B Wholesale)
                  </label>
                  <select
                    value={paymentTerms}
                    onChange={(e) =>
                      setPaymentTerms(e.target.value as "due_on_receipt" | "net_15" | "net_30")
                    }
                    className="w-full rounded-xl border border-black/[0.08] bg-zinc-50 px-2.5 py-1.5 text-[11px] font-semibold text-black focus:outline-none"
                  >
                    <option value="due_on_receipt">Due on Receipt (D2C Immediate)</option>
                    <option value="net_15">B2B Wholesale — Net 15 Terms</option>
                    <option value="net_30">B2B Wholesale — Net 30 Terms</option>
                  </select>
                </div>
              </div>

              {/* Grand Total */}
              <div className="border-t border-black/[0.08] pt-3.5 flex justify-between items-baseline font-black text-sm text-black">
                <span>Total Amount Due</span>
                <span className="text-xl font-mono text-black">
                  {MoneyMath.format({ amount: totals.totalMinor, currency: "USD" })}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || lines.length === 0}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-black py-3 text-xs font-bold text-white hover:bg-zinc-800 transition-all shadow-xs disabled:opacity-50 active:scale-[0.99]"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin text-white" />
              ) : (
                <ShoppingCart className="h-4 w-4 text-white" />
              )}
              <span>Submit &amp; Reserve Inventory</span>
            </button>
          </div>
        </div>
      </form>

      {/* Catalog Omnisearch Picker Modal */}
      {productPickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in-0 duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProductPickerOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-black/10 bg-white p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-black/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Boxes className="h-4 w-4 text-black" />
                <h3 className="text-sm font-bold text-black">Select Product from Store Catalog</h3>
              </div>
              <button
                onClick={() => setProductPickerOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:text-black hover:bg-zinc-100 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
              <input
                type="text"
                autoFocus
                placeholder="Search catalog by product name or SKU..."
                value={productSearchQuery}
                onChange={(e) => setProductSearchQuery(e.target.value)}
                className="w-full rounded-xl border border-black/[0.08] bg-zinc-50 pl-9 pr-4 py-2 text-xs font-medium text-black focus:outline-none focus:border-black/30 focus:bg-white"
              />
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-black/[0.05]">
              {filteredCatalog.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500">
                  No catalog products found matching &quot;{productSearchQuery}&quot;.
                </div>
              ) : (
                filteredCatalog.map((prod) => (
                  <button
                    key={prod.id || prod.sku}
                    type="button"
                    onClick={() => addProductToOrder(prod)}
                    className="flex w-full items-center justify-between p-3 text-left hover:bg-zinc-50 rounded-xl transition-colors group"
                  >
                    <div>
                      <span className="font-bold text-xs text-black block">{prod.title}</span>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="font-mono text-[11px] text-zinc-500 font-semibold">
                          {prod.sku}
                        </span>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.2 text-[9px] font-bold text-emerald-700 border border-emerald-200">
                          {prod.available} available
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-xs text-black block">
                        ${(prod.priceMinor / 100).toFixed(2)}
                      </span>
                      <span className="text-[10px] font-bold text-zinc-500 group-hover:text-black transition-colors">
                        + Add to Order
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
