'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Users,
  ArrowLeft,
  Mail,
  Phone,
  MapPin,
  Calendar,
  Sparkles,
  ShoppingBag,
  RotateCcw,
  Headphones,
  DollarSign,
  Clock,
  ExternalLink,
  Tag,
  ShieldCheck,
  Truck,
  CheckCircle2,
  AlertCircle,
  Copy,
  CreditCard,
  Send,
} from 'lucide-react';
import { KPICard } from '@/components/ui/kpi-card';
import { Sparkline } from '@/components/ui/sparkline';
import { StatusPill } from '@/components/ui/status-pill';
import { toast } from '@/components/ui/toast';

interface TimelineEvent {
  id: string;
  type: 'order' | 'fulfillment' | 'return' | 'ticket' | 'note';
  title: string;
  description: string;
  timestamp: string;
  amountMinor?: number;
  status?: string;
  link?: string;
}

export default function CustomerProfile360Page() {
  const params = useParams();
  const orgSlug = (params?.orgSlug as string) || 'acme-commerce';
  const customerId = (params?.id as string) || 'cust-101';

  const [customer, setCustomer] = useState({
    id: customerId,
    name: 'Alex Mercer',
    email: 'alex.mercer@example.com',
    phone: '+1 212-555-0143',
    segment: 'Champions',
    rfmScores: { r: 5, f: 5, m: 5 },
    totalSpentMinor: 168000,
    ordersCount: 14,
    avgOrderValueMinor: 12000,
    daysSinceLastOrder: 4,
    tags: ['vip', 'early-adopter', 'high-ltv', 'apparel-enthusiast'],
    addresses: [
      {
        id: 'addr-1',
        street1: '142 Grand Street, Apt 4B',
        city: 'Brooklyn',
        state: 'NY',
        zip: '11249',
        country: 'US',
        isDefault: true,
      },
    ],
    spendSparkline: [85, 120, 95, 140, 110, 160, 120],
    orderSparkline: [1, 2, 1, 3, 2, 3, 2],
    aovSparkline: [110, 115, 112, 118, 122, 119, 120],
  });

  const timelineEvents: TimelineEvent[] = [
    {
      id: 'ev-1',
      type: 'ticket',
      title: 'Support Ticket #TICK-1049 Opened',
      description: 'Customer asked: "Where is my order? Need delivery confirmation before Friday."',
      timestamp: '2 hours ago',
      status: 'open',
      link: `/${orgSlug}/support`,
    },
    {
      id: 'ev-2',
      type: 'fulfillment',
      title: 'Order #ORD-10892 Dispatched via USPS',
      description: 'Tracking #9400111899223199847120 • 3 line items packed at East Coast DC',
      timestamp: '1 day ago',
      status: 'in_transit',
      link: `/${orgSlug}/orders/ord-10892`,
    },
    {
      id: 'ev-3',
      type: 'order',
      title: 'Order #ORD-10892 Placed',
      description: 'Purchased Heavyweight Cotton Hoodie (Black/M) + Classic Cotton Tee (White/L x2)',
      timestamp: 'October 28, 2026',
      amountMinor: 14200,
      status: 'paid',
      link: `/${orgSlug}/orders/ord-10892`,
    },
    {
      id: 'ev-4',
      type: 'return',
      title: 'Return RMA-90812 Restocked & Refunded',
      description: 'Returned Heavyweight Fleece Hoodie (Black/M) • Grade A inspection • $85.00 refunded',
      timestamp: 'October 16, 2026',
      amountMinor: 8500,
      status: 'refunded',
      link: `/${orgSlug}/returns`,
    },
    {
      id: 'ev-5',
      type: 'order',
      title: 'Order #ORD-10842 Delivered',
      description: 'Purchased Heavyweight Fleece Hoodie (Black/M) via Shopify US',
      timestamp: 'October 12, 2026',
      amountMinor: 8500,
      status: 'delivered',
      link: `/${orgSlug}/orders/ord-10842`,
    },
  ];

  function copyToClipboard(text: string, label: string) {
    navigator.clipboard?.writeText(text);
    toast.success('Copied to Clipboard', `Copied ${label} (${text})`);
  }

  function handleIssueStoreCredit() {
    toast.success('Store Credit Issued', 'Added $25.00 promotional store credit to Alex Mercer.');
  }

  return (
    <div className="space-y-6 bg-white min-h-screen text-black select-none">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-black/[0.08] pb-4 gap-4 bg-white">
        <div className="flex items-center gap-3">
          <Link
            href={`/${orgSlug}/customers`}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-black hover:bg-zinc-50 transition-colors shadow-2xs"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-zinc-500 font-semibold">{customer.id}</span>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                ● {customer.segment}
              </span>
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-700 border border-black/[0.06]">
                Top 1% Spender
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-black mt-0.5">
              {customer.name}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleIssueStoreCredit}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs font-bold text-black hover:bg-zinc-50 transition-colors shadow-2xs"
          >
            <CreditCard className="h-3.5 w-3.5 text-zinc-600" />
            <span>Issue Store Credit</span>
          </button>
          <Link
            href={`/${orgSlug}/support?customer=${customer.email}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3.5 py-2 text-xs font-bold text-black hover:bg-zinc-50 transition-colors shadow-2xs"
          >
            <Headphones className="h-3.5 w-3.5 text-black" />
            <span>Open Support Ticket</span>
          </Link>
          <Link
            href={`/${orgSlug}/orders/new?customer=${customer.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-black px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-xs"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>Create Manual Order</span>
          </Link>
        </div>
      </div>

      {/* KPI Metric Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KPICard
          title="Total Lifetime Value"
          value={`$${(customer.totalSpentMinor / 100).toFixed(2)}`}
          changePercent={24.5}
          periodLabel="over 14 orders"
          sparkline={customer.spendSparkline}
          sparklineColor="#059669"
          icon={<DollarSign className="h-4 w-4 text-emerald-600" />}
          footer={
            <span className="text-[10px] text-zinc-400">
              Ranked #12 across entire store catalog
            </span>
          }
        />
        <KPICard
          title="Total Orders"
          value={customer.ordersCount.toString()}
          changePercent={14.2}
          periodLabel="vs cohort average (4.2)"
          sparkline={customer.orderSparkline}
          sparklineColor="#000000"
          icon={<ShoppingBag className="h-4 w-4 text-black" />}
          footer={
            <span className="text-[10px] text-zinc-400">
              Last purchase placed 4 days ago
            </span>
          }
        />
        <KPICard
          title="Average Order Value"
          value={`$${(customer.avgOrderValueMinor / 100).toFixed(2)}`}
          changePercent={3.1}
          periodLabel="consistent basket size"
          sparkline={customer.aovSparkline}
          sparklineColor="#059669"
          icon={<Sparkles className="h-4 w-4 text-black" />}
          footer={
            <span className="text-[10px] text-zinc-400">
              AOV: 2.6 items per purchase
            </span>
          }
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 bg-white">
        {/* Left Column: Customer Profile & RFM Matrix (4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 space-y-4 shadow-2xs">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Customer Identity &amp; Contact
            </h3>
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between text-black group">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Mail className="h-4 w-4 text-zinc-400 shrink-0" />
                  <span className="font-semibold truncate">{customer.email}</span>
                </div>
                <button
                  onClick={() => copyToClipboard(customer.email, 'email')}
                  className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-black p-1 transition-opacity"
                  title="Copy email"
                >
                  <Copy className="h-3 w-3" />
                </button>
              </div>

              <div className="flex items-center justify-between text-black group">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Phone className="h-4 w-4 text-zinc-400 shrink-0" />
                  <span className="font-semibold truncate">{customer.phone}</span>
                </div>
                <button
                  onClick={() => copyToClipboard(customer.phone, 'phone')}
                  className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-black p-1 transition-opacity"
                  title="Copy phone"
                >
                  <Copy className="h-3 w-3" />
                </button>
              </div>

              <div className="flex items-center gap-2.5 text-zinc-500">
                <Calendar className="h-4 w-4 text-zinc-400 shrink-0" />
                <span>Customer since February 2025 (21 months)</span>
              </div>
            </div>

            {/* RFM Segmentation Matrix */}
            <div className="pt-3.5 border-t border-black/[0.06] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-black uppercase tracking-wider">
                  RFM Analytics
                </span>
                <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  100th Percentile
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-zinc-50/70 p-2.5 border border-black/[0.06]">
                  <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">
                    Recency
                  </p>
                  <p className="text-lg font-black font-mono text-emerald-700 mt-0.5">
                    {customer.rfmScores.r}/5
                  </p>
                </div>
                <div className="rounded-xl bg-zinc-50/70 p-2.5 border border-black/[0.06]">
                  <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">
                    Frequency
                  </p>
                  <p className="text-lg font-black font-mono text-emerald-700 mt-0.5">
                    {customer.rfmScores.f}/5
                  </p>
                </div>
                <div className="rounded-xl bg-zinc-50/70 p-2.5 border border-black/[0.06]">
                  <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">
                    Monetary
                  </p>
                  <p className="text-lg font-black font-mono text-emerald-700 mt-0.5">
                    {customer.rfmScores.m}/5
                  </p>
                </div>
              </div>
            </div>

            {/* Customer Tags */}
            <div className="pt-3.5 border-t border-black/[0.06] space-y-2">
              <span className="text-xs font-bold text-black uppercase tracking-wider">
                Behavioral Tags
              </span>
              <div className="flex flex-wrap gap-1.5">
                {customer.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-lg bg-zinc-50 px-2.5 py-1 text-xs font-mono font-bold text-black border border-black/[0.08]"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            </div>

            {/* Default Shipping Address */}
            <div className="pt-3.5 border-t border-black/[0.06] space-y-2">
              <span className="text-xs font-bold text-black uppercase tracking-wider">
                Primary Shipping Address
              </span>
              {customer.addresses.map((addr) => (
                <div
                  key={addr.id}
                  className="rounded-xl bg-zinc-50/70 p-3.5 border border-black/[0.06] text-xs space-y-1"
                >
                  <div className="flex items-center justify-between text-zinc-400">
                    <span className="font-bold text-black text-[11px] uppercase tracking-wider">
                      Default Destination
                    </span>
                    <MapPin className="h-3.5 w-3.5 text-black" />
                  </div>
                  <p className="text-black font-semibold pt-1">{addr.street1}</p>
                  <p className="text-zinc-500 font-medium">
                    {addr.city}, {addr.state} {addr.zip}, {addr.country}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Unified Chronological Activity Timeline (8 cols) */}
        <div className="lg:col-span-8 space-y-5">
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-2xs space-y-5">
            <div className="flex items-center justify-between border-b border-black/[0.06] pb-3.5">
              <div>
                <h3 className="text-sm font-bold text-black uppercase tracking-wider">
                  Customer 360 Lifetime Timeline
                </h3>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Chronological unified log of order purchases, shipments, returns, and support interactions.
                </p>
              </div>
              <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[10px] font-mono font-bold text-zinc-600 border border-black/[0.06]">
                {timelineEvents.length} Recorded Events
              </span>
            </div>

            {/* Vertical Activity Stream */}
            <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-zinc-200">
              {timelineEvents.map((ev) => {
                const iconMap = {
                  order: ShoppingBag,
                  fulfillment: Truck,
                  return: RotateCcw,
                  ticket: Headphones,
                  note: Sparkles,
                };
                const IconComp = iconMap[ev.type] || Sparkles;

                return (
                  <div key={ev.id} className="relative group">
                    {/* Event Dot */}
                    <div
                      className={`absolute -left-6 top-1 flex h-5 w-5 items-center justify-center rounded-full border-2 bg-white transition-transform group-hover:scale-110 ${
                        ev.type === 'order'
                          ? 'border-emerald-600 text-emerald-600'
                          : ev.type === 'fulfillment'
                          ? 'border-black text-black'
                          : ev.type === 'return'
                          ? 'border-rose-500 text-rose-500'
                          : 'border-blue-600 text-blue-600'
                      }`}
                    >
                      <IconComp className="h-2.5 w-2.5" />
                    </div>

                    {/* Event Card */}
                    <div className="rounded-xl border border-black/[0.06] bg-zinc-50/50 p-4 transition-all hover:bg-white hover:border-black/20 hover:shadow-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-bold text-black truncate">
                            {ev.title}
                          </span>
                          {ev.status && (
                            <span
                              className={`rounded-full px-2 py-0.2 text-[9px] font-mono font-bold uppercase ${
                                ev.status === 'paid' || ev.status === 'delivered'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : ev.status === 'open'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-zinc-100 text-zinc-700 border border-black/[0.06]'
                              }`}
                            >
                              {ev.status}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {ev.amountMinor !== undefined && (
                            <span className="font-mono font-bold text-xs text-black">
                              ${(ev.amountMinor / 100).toFixed(2)}
                            </span>
                          )}
                          <span className="text-[10px] text-zinc-400 font-mono">
                            {ev.timestamp}
                          </span>
                        </div>
                      </div>

                      <p className="mt-1 text-xs text-zinc-600 leading-relaxed">
                        {ev.description}
                      </p>

                      {ev.link && (
                        <div className="mt-2.5 pt-2 border-t border-black/[0.04] flex justify-end">
                          <Link
                            href={ev.link}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-black hover:text-zinc-600 transition-colors"
                          >
                            <span>Inspect record</span>
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
