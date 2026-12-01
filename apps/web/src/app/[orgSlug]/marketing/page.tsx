'use client';

import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import {
  Megaphone,
  Ticket,
  TrendingUp,
  DollarSign,
  Users,
  Percent,
  CheckCircle2,
  Link2,
  Copy,
  Plus,
  X,
  Radio,
  Plug,
  RefreshCw,
  Trash2,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { KPICard as KpiCard } from '@/components/ui/kpi-card';
import {
  MarketingService,
  MARKETING_CHANNEL_CATALOG,
  type DiscountRule,
  type MarketingChannelDefinition,
  type MarketingChannelPlatform,
} from '@storefront-ops/core';

interface CampaignSummary {
  totalAdSpendMinor: number;
  totalAttributedRevenueMinor: number;
  totalStoreGrossSalesMinor: number;
  totalNewCustomers: number;
  blendedMer: number;
  blendedRoas: number;
  avgRoas: number;
}

export default function MarketingPage() {
  const params = useParams();
  const orgSlug = (params?.orgSlug as string) || 'acme-commerce';

  const [activeTab, setActiveTab] = useState<'channels' | 'connected' | 'campaigns' | 'discounts' | 'utm'>('channels');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [channelSearch, setChannelSearch] = useState('');

  const [catalog, setCatalog] = useState<MarketingChannelDefinition[]>(MARKETING_CHANNEL_CATALOG);
  const [connectedChannels, setConnectedChannels] = useState<any[]>([]);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [summary, setSummary] = useState<CampaignSummary>({
    totalAdSpendMinor: 0,
    totalAttributedRevenueMinor: 0,
    totalStoreGrossSalesMinor: 0,
    totalNewCustomers: 0,
    blendedMer: 0,
    blendedRoas: 0,
    avgRoas: 0,
  });
  const [discounts, setDiscounts] = useState<DiscountRule[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [syncingChannelId, setSyncingChannelId] = useState<string | null>(null);

  // Dedicated Single-Channel Connect Modal State
  const [connectModalChannel, setConnectModalChannel] = useState<MarketingChannelDefinition | null>(null);
  const [channelAccountName, setChannelAccountName] = useState('');
  const [channelAccountId, setChannelAccountId] = useState('');
  const [channelTrackingMode, setChannelTrackingMode] = useState('');
  const [channelToken, setChannelToken] = useState('');
  const [isConnectingChannel, setIsConnectingChannel] = useState(false);

  // New Campaign Modal State
  const [createCampaignOpen, setCreateCampaignOpen] = useState(false);
  const [cmpName, setCmpName] = useState('');
  const [cmpChannel, setCmpChannel] = useState('Meta Ads (Instagram & Facebook)');
  const [cmpSpendDollars, setCmpSpendDollars] = useState(1200);
  const [cmpRevenueDollars, setCmpRevenueDollars] = useState(5400);
  const [cmpNewCustomers, setCmpNewCustomers] = useState(110);
  const [isCreatingCampaign, setIsCreatingCampaign] = useState(false);

  // New Discount Modal State
  const [createDiscountOpen, setCreateDiscountOpen] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newType, setNewType] = useState<'percentage' | 'fixed_amount' | 'free_shipping'>('percentage');
  const [newValue, setNewValue] = useState(15);
  const [newStacking, setNewStacking] = useState<'exclusive' | 'stackable_with_shipping' | 'unrestricted'>('stackable_with_shipping');

  // UTM Builder State
  const [utmBaseUrl, setUtmBaseUrl] = useState('https://storefront.example.com/products/hoodie');
  const [utmSource, setUtmSource] = useState('instagram');
  const [utmMedium, setUtmMedium] = useState('paid_social');
  const [utmCampaign, setUtmCampaign] = useState('fall_collection_2026');
  const [utmGenerated, setUtmGenerated] = useState('');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const fetchData = async () => {
    try {
      const [chRes, cmpRes, discRes] = await Promise.all([
        fetch('/api/marketing/channels'),
        fetch('/api/marketing/campaigns'),
        fetch('/api/marketing/discounts'),
      ]);
      const chData = await chRes.json();
      const cmpData = await cmpRes.json();
      const discData = await discRes.json();

      if (chData.catalog) setCatalog(chData.catalog);
      if (chData.channels) setConnectedChannels(chData.channels);
      if (cmpData.campaigns) setCampaigns(cmpData.campaigns);
      if (cmpData.summary) setSummary(cmpData.summary);
      if (discData.discounts) setDiscounts(discData.discounts);
    } catch {
      // Fallback
    }
  };

  useEffect(() => {
    fetchData();
  }, [orgSlug]);

  useEffect(() => {
    try {
      const link = MarketingService.buildUtmLink(utmBaseUrl, {
        source: utmSource,
        medium: utmMedium,
        campaign: utmCampaign,
      });
      setUtmGenerated(link);
    } catch {
      setUtmGenerated('');
    }
  }, [utmBaseUrl, utmSource, utmMedium, utmCampaign]);

  const openConnectModal = (def: MarketingChannelDefinition) => {
    setConnectModalChannel(def);
    setChannelAccountName('');
    setChannelAccountId('');
    setChannelToken('');
    setChannelTrackingMode(def.trackingModes[0] || 'Standard');
  };

  const handleConnectChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectModalChannel) return;
    setIsConnectingChannel(true);
    try {
      const res = await fetch('/api/marketing/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: connectModalChannel.id,
          name: channelAccountName || `${connectModalChannel.shortName} Account`,
          accountId: channelAccountId,
          trackingMode: channelTrackingMode,
          apiToken: channelToken || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message);
        setConnectModalChannel(null);
        setActiveTab('connected');
        await fetchData();
      } else {
        showToast(data.error || 'Failed to connect marketing channel.');
      }
    } catch {
      showToast('Network error connecting marketing channel.');
    } finally {
      setIsConnectingChannel(false);
    }
  };

  const handleSyncChannel = async (channelId: string) => {
    setSyncingChannelId(channelId);
    try {
      const res = await fetch('/api/marketing/channels/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message);
        await fetchData();
      } else {
        showToast(data.error || 'Failed to sync channel.');
      }
    } catch {
      showToast('Network error syncing marketing channel.');
    } finally {
      setSyncingChannelId(null);
    }
  };

  const handleDisconnectChannel = async (channelId: string) => {
    try {
      const res = await fetch('/api/marketing/channels', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message);
        await fetchData();
      } else {
        showToast(data.error || 'Failed to disconnect channel.');
      }
    } catch {
      showToast('Network error disconnecting channel.');
    }
  };

  const handleUseInUtm = (source: string, medium: string, nameHint?: string) => {
    setUtmSource(source);
    setUtmMedium(medium);
    if (nameHint) {
      setUtmCampaign(nameHint.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'campaign_2026');
    }
    setActiveTab('utm');
    showToast(`Loaded ${source} / ${medium} into UTM Campaign Link Builder.`);
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmpName.trim()) return;
    setIsCreatingCampaign(true);
    try {
      const res = await fetch('/api/marketing/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cmpName,
          channel: cmpChannel,
          adSpendMinor: Math.round(cmpSpendDollars * 100),
          attributedRevenueMinor: Math.round(cmpRevenueDollars * 100),
          newCustomersCount: Math.max(0, Math.round(cmpNewCustomers)),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message);
        setCreateCampaignOpen(false);
        setCmpName('');
        setActiveTab('campaigns');
        await fetchData();
      } else {
        showToast(data.error || 'Failed to create campaign.');
      }
    } catch {
      showToast('Network error creating campaign.');
    } finally {
      setIsCreatingCampaign(false);
    }
  };

  const handleCreateDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim()) return;

    try {
      const res = await fetch('/api/marketing/discounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: newCode,
          type: newType,
          value: newType === 'fixed_amount' ? newValue * 100 : newValue,
          stackingRule: newStacking,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message);
        setCreateDiscountOpen(false);
        setNewCode('');
        await fetchData();
      } else {
        showToast(data.error || 'Failed to create discount.');
      }
    } catch {
      showToast('Network error creating discount.');
    }
  };

  const filteredChannels = catalog.filter((item) => {
    const matchesCat = categoryFilter === 'all' || item.category === categoryFilter;
    const q = channelSearch.toLowerCase().trim();
    const matchesQ =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.shortName.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q);
    return matchesCat && matchesQ;
  });

  const campaignChannelOptions = Array.from(
    new Set([
      ...connectedChannels.map((c) => c.platformName || c.name),
      'Meta Ads (Instagram & Facebook)',
      'Google Ads & Shopping',
      'Amazon Ads (Sponsored Products)',
      'Flipkart Ads (PLA & PCA)',
      'WhatsApp Business API (CRM)',
    ])
  ).slice(0, 6);

  const categoryBadgeLabel = (cat: MarketingChannelDefinition['category']) => {
    switch (cat) {
      case 'paid_social_search':
        return 'Paid Social & Search';
      case 'marketplace_ads':
        return 'Marketplace Ads';
      case 'messaging_crm':
        return 'WhatsApp & Email';
      case 'analytics_affiliates':
        return 'Analytics & Affiliates';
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
            <span className="text-xs font-semibold uppercase tracking-wider text-orange-600">
              Growth &amp; Acquisition
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-black border border-zinc-300">
              {catalog.length} Marketing Channels &bull; Multi-Touch Attribution
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-black">
            Marketing Channels, Campaigns &amp; Promotions
          </h1>
          <p className="mt-0.5 text-sm text-zinc-600">
            Connect Meta Ads, Google Ads, Amazon/Flipkart/Meesho Ads, WhatsApp CRM, Klaviyo, and Creators to track true blended ROAS &amp; CAC.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setCreateCampaignOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-bold text-black hover:bg-zinc-100 transition-colors shadow-sm"
          >
            <Megaphone className="h-3.5 w-3.5" />
            <span>Launch Campaign</span>
          </button>
          <button
            onClick={() => setCreateDiscountOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-black px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Create Promo Code</span>
          </button>
        </div>
      </div>

      {/* Live KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Total Ad Spend"
          value={`$${(summary.totalAdSpendMinor / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
          description={`${connectedChannels.length} connected channel${connectedChannels.length === 1 ? '' : 's'}`}
          icon={<DollarSign className="h-5 w-5 text-black" />}
        />
        <KpiCard
          title="Attributed Revenue"
          value={`$${(summary.totalAttributedRevenueMinor / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
          description={`Across ${campaigns.length} tracked campaign${campaigns.length === 1 ? '' : 's'}`}
          icon={<TrendingUp className="h-5 w-5 text-emerald-600" />}
        />
        <KpiCard
          title="Blended ROAS"
          value={`${summary.blendedRoas || 0}x`}
          description={`Store MER: ${summary.blendedMer || 0}x`}
          icon={<Percent className="h-5 w-5 text-emerald-600" />}
        />
        <KpiCard
          title="New Customers Acquired"
          value={String(summary.totalNewCustomers || 0)}
          description="Paid & CRM acquisition"
          icon={<Users className="h-5 w-5 text-black" />}
        />
      </div>

      {/* Navigation Tabs (Wrap cleanly, no horizontal scroll) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200">
        <button
          onClick={() => setActiveTab('channels')}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition-colors ${
            activeTab === 'channels'
              ? 'border-black text-black'
              : 'border-transparent text-zinc-600 hover:text-black'
          }`}
        >
          <Radio className="h-4 w-4" />
          <span>Marketing Channels ({catalog.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('connected')}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition-colors ${
            activeTab === 'connected'
              ? 'border-black text-black'
              : 'border-transparent text-zinc-600 hover:text-black'
          }`}
        >
          <Plug className="h-4 w-4 text-emerald-600" />
          <span>Connected Accounts</span>
          <span className="rounded-full bg-white border border-zinc-300 px-2 py-0.5 text-xs text-black font-mono">
            {connectedChannels.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('campaigns')}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition-colors ${
            activeTab === 'campaigns'
              ? 'border-black text-black'
              : 'border-transparent text-zinc-600 hover:text-black'
          }`}
        >
          <Megaphone className="h-4 w-4" />
          <span>Active Campaigns</span>
          <span className="rounded-full bg-white border border-zinc-300 px-2 py-0.5 text-xs text-black font-mono">
            {campaigns.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('discounts')}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition-colors ${
            activeTab === 'discounts'
              ? 'border-black text-black'
              : 'border-transparent text-zinc-600 hover:text-black'
          }`}
        >
          <Ticket className="h-4 w-4" />
          <span>Discounts &amp; Stacking</span>
          <span className="rounded-full bg-white border border-zinc-300 px-2 py-0.5 text-xs text-black font-mono">
            {discounts.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('utm')}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition-colors ${
            activeTab === 'utm'
              ? 'border-black text-black'
              : 'border-transparent text-zinc-600 hover:text-black'
          }`}
        >
          <Link2 className="h-4 w-4" />
          <span>UTM Link Builder</span>
        </button>
      </div>

      {/* Tab 1: Marketing Channels Directory */}
      {activeTab === 'channels' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {[
                { id: 'all', label: 'All Marketing Channels' },
                { id: 'paid_social_search', label: 'Paid Ads (Meta, Google, TikTok)' },
                { id: 'marketplace_ads', label: 'Marketplace Ads (Amazon, Flipkart, Meesho)' },
                { id: 'messaging_crm', label: 'WhatsApp & Email CRM' },
                { id: 'analytics_affiliates', label: 'GA4 & Affiliates' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`rounded-lg px-3 py-1.5 font-bold border transition-colors ${
                    categoryFilter === cat.id
                      ? 'bg-black text-white border-black'
                      : 'bg-white text-zinc-600 border-zinc-200 hover:border-black hover:text-black'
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
                placeholder="Search Meta, Google, WhatsApp..."
                value={channelSearch}
                onChange={(e) => setChannelSearch(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white pl-8 pr-3 py-1.5 text-xs text-black"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredChannels.map((item) => {
              const count = connectedChannels.filter((c) => c.platform === item.id).length;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-zinc-200 bg-white p-5 flex flex-col justify-between space-y-4 hover:border-black transition-all shadow-sm"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded border border-zinc-300 bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-black">
                        {categoryBadgeLabel(item.category)}
                      </span>
                      {count > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                          {count} Connected
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-zinc-500">{item.region}</span>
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

                  <div className="pt-3 border-t border-zinc-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleUseInUtm(item.defaultUtmSource, item.defaultUtmMedium, item.shortName)}
                      className="text-[11px] font-bold text-zinc-600 hover:text-black underline underline-offset-2"
                    >
                      Use in UTM
                    </button>
                    <button
                      type="button"
                      onClick={() => openConnectModal(item)}
                      className="rounded-lg bg-black px-3.5 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 transition-colors"
                    >
                      {count > 0 ? 'Add Account' : `Connect ${item.shortName}`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 2: Connected Marketing Accounts */}
      {activeTab === 'connected' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {connectedChannels.length === 0 ? (
            <div className="col-span-full rounded-xl border border-zinc-200 bg-white p-8 text-center space-y-3">
              <p className="text-sm font-bold text-black">No Marketing Channels Connected Yet</p>
              <p className="text-xs text-zinc-600">
                Choose a platform from the Marketing Channels directory to start syncing spend and ROAS.
              </p>
              <button
                onClick={() => setActiveTab('channels')}
                className="rounded-lg bg-black px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800"
              >
                Browse Marketing Channels
              </button>
            </div>
          ) : (
            connectedChannels.map((ch) => (
              <div key={ch.id} className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4 shadow-sm">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-white border border-zinc-300 text-black font-mono text-[10px] font-bold uppercase px-1.5 py-0.5">
                        {ch.shortName}
                      </span>
                      <span className="rounded bg-zinc-50 border border-zinc-200 text-zinc-700 text-[10px] font-semibold px-1.5 py-0.5">
                        {ch.trackingMode}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                        <span className="h-2 w-2 rounded-full bg-emerald-600" />
                        Connected
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-black mt-1">{ch.name}</h3>
                    <p className="text-xs text-zinc-500 font-medium">
                      Account ID: <span className="font-mono text-black">{ch.accountId}</span> &bull; Last synced: {ch.lastSyncAt}
                    </p>
                  </div>

                  <button
                    onClick={() => handleDisconnectChannel(ch.id)}
                    className="p-1.5 text-zinc-400 hover:text-red-600 rounded hover:bg-zinc-100 transition-colors"
                    title="Disconnect marketing channel"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg bg-white p-2.5 border border-zinc-200">
                    <p className="text-[10px] text-zinc-500 font-semibold uppercase">Synced Spend</p>
                    <p className="text-sm font-bold font-mono text-black mt-0.5">
                      ${(Number(ch.adSpendSyncedMinor || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 border border-zinc-200">
                    <p className="text-[10px] text-zinc-500 font-semibold uppercase">Attributed Rev</p>
                    <p className="text-sm font-bold font-mono text-emerald-600 mt-0.5">
                      ${(Number(ch.attributedRevenueMinor || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div className="rounded-lg bg-white p-2.5 border border-zinc-200">
                    <p className="text-[10px] text-zinc-500 font-semibold uppercase">Default UTM</p>
                    <p className="text-xs font-bold font-mono text-black mt-1 truncate">
                      {ch.utmSource} / {ch.utmMedium}
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-zinc-200 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => handleUseInUtm(ch.utmSource, ch.utmMedium, ch.name)}
                    className="font-bold text-zinc-700 hover:text-black flex items-center gap-1 text-[11px]"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Generate UTM Link</span>
                  </button>
                  <button
                    type="button"
                    disabled={syncingChannelId === ch.id}
                    onClick={() => handleSyncChannel(ch.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1 font-bold text-black hover:bg-zinc-100 transition-colors shadow-xs disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${syncingChannelId === ch.id ? 'animate-spin' : ''}`} />
                    <span>{syncingChannelId === ch.id ? 'Syncing...' : 'Sync Spend & ROAS'}</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 3: Campaigns */}
      {activeTab === 'campaigns' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-sm">
            <table className="w-full text-left text-sm bg-white">
              <thead className="border-b border-zinc-200 bg-white text-xs font-bold text-black uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Campaign Name</th>
                  <th className="py-3 px-4">Channel</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Ad Spend</th>
                  <th className="py-3 px-4">Attributed Revenue</th>
                  <th className="py-3 px-4">ROAS</th>
                  <th className="py-3 px-4">CAC</th>
                  <th className="py-3 px-4 text-right">New Customers</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 font-medium bg-white">
                {campaigns.map((cmp) => (
                  <tr key={cmp.id} className="hover:bg-zinc-50 transition-colors bg-white">
                    <td className="py-3.5 px-4 font-bold text-black">{cmp.name}</td>
                    <td className="py-3.5 px-4 text-xs text-zinc-600 font-medium">{cmp.channel}</td>
                    <td className="py-3.5 px-4">
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-500 capitalize">
                        {cmp.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-black">
                      ${(cmp.adSpendMinor / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-emerald-600 font-bold">
                      ${(cmp.attributedRevenueMinor / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-black">{cmp.roas}x</td>
                    <td className="py-3.5 px-4 font-mono text-zinc-700">
                      ${(cmp.cacMinor / 100).toFixed(2)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold text-black">
                      +{cmp.newCustomersCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Discounts & Stacking */}
      {activeTab === 'discounts' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-sm">
            <table className="w-full text-left text-sm bg-white">
              <thead className="border-b border-zinc-200 bg-white text-xs font-bold text-black uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Coupon Code</th>
                  <th className="py-3 px-4">Discount Type</th>
                  <th className="py-3 px-4">Value</th>
                  <th className="py-3 px-4">Min Spend</th>
                  <th className="py-3 px-4">Stacking Policy</th>
                  <th className="py-3 px-4">Usage</th>
                  <th className="py-3 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 font-medium bg-white">
                {discounts.map((d) => (
                  <tr key={d.id} className="hover:bg-zinc-50 transition-colors bg-white">
                    <td className="py-3.5 px-4 font-mono font-bold text-black">{d.code}</td>
                    <td className="py-3.5 px-4 text-xs text-zinc-600 capitalize font-medium">{d.type.replace('_', ' ')}</td>
                    <td className="py-3.5 px-4 font-mono font-bold text-black">
                      {d.type === 'percentage'
                        ? `${d.value}% Off`
                        : d.type === 'fixed_amount'
                        ? `$${(d.value / 100).toFixed(2)} Off`
                        : d.type === 'free_shipping'
                        ? 'Free Shipping'
                        : 'Tiered Threshold'}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-zinc-600 font-medium">
                      {d.minSpendMinor ? `$${(d.minSpendMinor / 100).toFixed(2)}` : 'None'}
                    </td>
                    <td className="py-3.5 px-4">
                      {d.stackingRule === 'exclusive' ? (
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-red-600 border border-red-500">
                          Exclusive (No Stacking)
                        </span>
                      ) : d.stackingRule === 'stackable_with_shipping' ? (
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-orange-600 border border-orange-400">
                          Stacks with Shipping
                        </span>
                      ) : (
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-500">
                          Unrestricted Stacking
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-black font-semibold">
                      {d.currentUsageCount || 0} / {d.maxUsageTotal || '∞'}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <span className="rounded bg-white border border-zinc-300 text-[11px] font-bold text-black px-2 py-0.5">Active</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 5: UTM Link Builder */}
      {activeTab === 'utm' && (
        <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-5 shadow-sm">
          <div>
            <h3 className="text-base font-bold text-black">Marketing Campaign Link Builder</h3>
            <p className="text-xs text-zinc-600 mt-0.5 font-medium">
              Generate standardized UTM links for Meta, Google, Amazon/Flipkart Ads, WhatsApp CRM, Klaviyo, and Creators.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-black font-bold mb-1">Destination URL:</label>
              <input
                type="text"
                value={utmBaseUrl}
                onChange={(e) => setUtmBaseUrl(e.target.value)}
                className="w-full rounded-lg bg-white border border-zinc-300 p-2.5 text-black font-mono focus:border-black focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-black font-bold mb-1">Campaign Name (utm_campaign):</label>
              <input
                type="text"
                value={utmCampaign}
                onChange={(e) => setUtmCampaign(e.target.value)}
                className="w-full rounded-lg bg-white border border-zinc-300 p-2.5 text-black font-mono focus:border-black focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-black font-bold mb-1">Source (utm_source):</label>
              <input
                type="text"
                value={utmSource}
                onChange={(e) => setUtmSource(e.target.value)}
                placeholder="instagram, google, whatsapp, amazon_ads"
                className="w-full rounded-lg bg-white border border-zinc-300 p-2.5 text-black font-mono focus:border-black focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-black font-bold mb-1">Medium (utm_medium):</label>
              <input
                type="text"
                value={utmMedium}
                onChange={(e) => setUtmMedium(e.target.value)}
                placeholder="paid_social, cpc, crm_broadcast, email"
                className="w-full rounded-lg bg-white border border-zinc-300 p-2.5 text-black font-mono focus:border-black focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-lg bg-zinc-50 p-4 border border-zinc-200 space-y-2">
            <span className="text-xs font-bold text-black">Generated Tracking Link:</span>
            <div className="flex items-center justify-between gap-3 font-mono text-xs text-black bg-white p-2.5 rounded border border-zinc-300 break-all">
              <span>{utmGenerated}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(utmGenerated);
                  showToast('Tracking URL copied to clipboard!');
                }}
                className="flex items-center gap-1 rounded bg-black hover:bg-zinc-800 text-white px-3 py-1 text-xs font-bold whitespace-nowrap shadow-xs transition-colors"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Single-Channel Connect Modal (Locked to chosen platform, no dropdowns, no scrolling) */}
      {connectModalChannel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl space-y-4 text-black">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-black" />
                <div>
                  <h3 className="text-base font-bold text-black">Connect {connectModalChannel.shortName}</h3>
                  <p className="text-[11px] text-zinc-500">{connectModalChannel.name}</p>
                </div>
              </div>
              <button
                onClick={() => setConnectModalChannel(null)}
                className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 hover:text-black transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConnectChannel} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-black mb-1">Account Label</label>
                <input
                  type="text"
                  required
                  value={channelAccountName}
                  onChange={(e) => setChannelAccountName(e.target.value)}
                  placeholder={`e.g. Acme ${connectModalChannel.shortName}`}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-black focus:border-black focus:outline-none"
                />
              </div>

              {connectModalChannel.trackingModes.length > 0 && (
                <div>
                  <label className="block font-bold text-black mb-1.5">Attribution / Tracking Mode</label>
                  <div className="flex flex-wrap gap-1.5">
                    {connectModalChannel.trackingModes.map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setChannelTrackingMode(mode)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          channelTrackingMode === mode
                            ? 'bg-black text-white border-black'
                            : 'bg-white text-zinc-700 border-zinc-200 hover:border-black hover:text-black'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-black mb-1">{connectModalChannel.accountIdLabel}</label>
                  <input
                    type="text"
                    required
                    value={channelAccountId}
                    onChange={(e) => setChannelAccountId(e.target.value)}
                    placeholder={connectModalChannel.accountIdPlaceholder}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-black focus:border-black focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-black mb-1">{connectModalChannel.tokenLabel}</label>
                  <input
                    type="password"
                    value={channelToken}
                    onChange={(e) => setChannelToken(e.target.value)}
                    placeholder={connectModalChannel.tokenPlaceholder}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-black focus:border-black focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-200">
                <button
                  type="button"
                  onClick={() => setConnectModalChannel(null)}
                  className="px-4 py-1.5 text-zinc-600 hover:text-black font-bold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isConnectingChannel}
                  className="rounded-lg bg-black px-5 py-1.5 font-bold text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors shadow-sm"
                >
                  {isConnectingChannel ? 'Connecting...' : `Connect ${connectModalChannel.shortName}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Launch / Log Campaign Modal */}
      {createCampaignOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl space-y-4 text-black">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <h3 className="text-base font-bold text-black">Launch / Log Marketing Campaign</h3>
              <button
                onClick={() => setCreateCampaignOpen(false)}
                className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 hover:text-black transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCampaign} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-black mb-1">Campaign Name</label>
                <input
                  type="text"
                  required
                  value={cmpName}
                  onChange={(e) => setCmpName(e.target.value)}
                  placeholder="e.g. Festive Bundle Retargeting"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs text-black focus:border-black focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-black mb-1.5">Channel</label>
                <div className="flex flex-wrap gap-1.5">
                  {campaignChannelOptions.map((chOption) => (
                    <button
                      key={chOption}
                      type="button"
                      onClick={() => setCmpChannel(chOption)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        cmpChannel === chOption
                          ? 'bg-black text-white border-black'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:border-black hover:text-black'
                      }`}
                    >
                      {chOption}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-black mb-1">Ad Spend ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={cmpSpendDollars}
                    onChange={(e) => setCmpSpendDollars(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-black"
                  />
                </div>
                <div>
                  <label className="block font-bold text-black mb-1">Attributed Rev ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={cmpRevenueDollars}
                    onChange={(e) => setCmpRevenueDollars(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-black"
                  />
                </div>
                <div>
                  <label className="block font-bold text-black mb-1">New Customers</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={cmpNewCustomers}
                    onChange={(e) => setCmpNewCustomers(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs text-black"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-200">
                <button
                  type="button"
                  onClick={() => setCreateCampaignOpen(false)}
                  className="px-4 py-1.5 text-zinc-600 hover:text-black font-bold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingCampaign}
                  className="rounded-lg bg-black px-5 py-1.5 font-bold text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors shadow-sm"
                >
                  {isCreatingCampaign ? 'Saving...' : 'Save Campaign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Discount Modal */}
      {createDiscountOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl space-y-5 text-black">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <h3 className="text-lg font-bold text-black">Create Promotional Discount</h3>
              <button
                onClick={() => setCreateDiscountOpen(false)}
                className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 hover:text-black transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateDiscount} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-black mb-1">Coupon Code:</label>
                <input
                  type="text"
                  required
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="e.g. FLASH20"
                  className="w-full rounded-lg bg-white border border-zinc-300 p-2.5 font-mono uppercase text-black font-bold focus:border-black focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-black mb-1">Discount Type:</label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'percentage', label: 'Percentage (%)' },
                    { id: 'fixed_amount', label: 'Fixed Amount ($)' },
                    { id: 'free_shipping', label: 'Free Shipping' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setNewType(opt.id as any)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                        newType === opt.id
                          ? 'bg-black text-white border-black'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:border-black hover:text-black'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {newType !== 'free_shipping' && (
                <div>
                  <label className="block font-bold text-black mb-1">
                    {newType === 'percentage' ? 'Percentage Off (%):' : 'Amount Off ($):'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={newValue}
                    onChange={(e) => setNewValue(parseFloat(e.target.value) || 0)}
                    className="w-full rounded-lg bg-white border border-zinc-300 p-2.5 font-mono text-black font-bold focus:border-black focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-black mb-1">Stacking Rule Policy:</label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'stackable_with_shipping', label: 'Stack w/ Shipping' },
                    { id: 'exclusive', label: 'Exclusive' },
                    { id: 'unrestricted', label: 'Unrestricted' },
                  ].map((rule) => (
                    <button
                      key={rule.id}
                      type="button"
                      onClick={() => setNewStacking(rule.id as any)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                        newStacking === rule.id
                          ? 'bg-black text-white border-black'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:border-black hover:text-black'
                      }`}
                    >
                      {rule.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-200">
                <button
                  type="button"
                  onClick={() => setCreateDiscountOpen(false)}
                  className="px-4 py-2 text-zinc-600 hover:text-black font-bold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-black px-5 py-2 font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm"
                >
                  Create Code
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
