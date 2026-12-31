"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import type { InvitationDto, TeamMemberDto } from "@/lib/types/api";
import { useParams } from "next/navigation";
import { useWorkspace } from "@/components/shell/workspace-context";
import {
  CreditCard,
  Key,
  Activity,
  Gauge,
  ShieldCheck,
  GitBranch,
  CheckCircle2,
  Rocket,
  TrendingUp,
  Building2,
  Users,
  Save,
  ArrowRight,
  Shield,
  UserPlus,
  Trash2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

export default function SettingsHubPage() {
  const params = useParams();
  const orgSlug = (params?.orgSlug as string) || "acme-commerce";
  const workspace = useWorkspace();

  const [orgName, setOrgName] = useState("Workspace");
  const [currency, setCurrency] = useState("USD");
  const [timezone, setTimezone] = useState("America/New_York (EST)");
  const [orderPrefix, setOrderPrefix] = useState("ORD-");
  const [planName, setPlanName] = useState("Growth Plan");
  const [planStatus, setPlanStatus] = useState("Active");
  const [teamMembers, setTeamMembers] = useState<TeamMemberDto[]>([]);
  const [invitations, setInvitations] = useState<InvitationDto[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("fulfillment");
  const [latestInviteLink, setLatestInviteLink] = useState<string | null>(null);
  const [devToolsOpen, setDevToolsOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  useEffect(() => {
    const cachedOrg = (
      workspace?.orgData as {
        organization?: { name?: string; default_currency?: string; timezone?: string };
      } | null
    )?.organization;

    if (cachedOrg) {
      setOrgName(cachedOrg.name || orgSlug);
      setCurrency(cachedOrg.default_currency || "USD");
      setTimezone(cachedOrg.timezone || "America/New_York (EST)");
    }

    const orgPromise = cachedOrg
      ? Promise.resolve(null)
      : fetch("/api/organizations").then((r) => (r.ok ? r.json() : null));

    Promise.all([
      orgPromise,
      fetch("/api/organizations/invitations").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/billing/subscription").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([orgData, invData, subData]) => {
        if (orgData?.organization) {
          setOrgName(orgData.organization.name || orgSlug);
          setCurrency(orgData.organization.default_currency || "USD");
          setTimezone(orgData.organization.timezone || "America/New_York (EST)");
        }
        if (Array.isArray(invData?.members)) setTeamMembers(invData.members);
        if (Array.isArray(invData?.invitations)) setInvitations(invData.invitations);
        if (subData?.plan?.name) setPlanName(subData.plan.name);
        if (subData?.subscription?.status) setPlanStatus(subData.subscription.status);
      })
      .catch(() => {});
  }, [orgSlug, workspace?.orgData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/organizations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: orgName,
          defaultCurrency: currency,
          timezone,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await workspace?.refreshWorkspace();
        showToast("Organization settings saved permanently!");
      } else {
        showToast(data.error || "Failed to save organization settings.");
      }
    } catch {
      showToast("Network error saving settings.");
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    try {
      const res = await fetch("/api/organizations/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      });
      const data = await res.json();
      if (res.ok && data.invitation) {
        setInvitations((prev) => [data.invitation, ...prev]);
        setInviteEmail("");
        setInviteOpen(false);
        const shareLink = data.inviteUrl || data.invitation.devInviteUrl || null;
        setLatestInviteLink(shareLink);
        showToast(
          data.emailDispatched
            ? `Invitation emailed to ${data.invitation.email}!`
            : `Invite link generated for ${data.invitation.email} — copy & share below.`
        );
      } else {
        showToast(data.error || "Failed to send invitation.");
      }
    } catch {
      showToast("Network error sending invitation.");
    }
  };

  const handleRevokeInvite = async (invId: string) => {
    const res = await fetch(`/api/organizations/invitations?id=${encodeURIComponent(invId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setInvitations((prev) => prev.map((i) => (i.id === invId ? { ...i, status: "revoked" } : i)));
      showToast("Invitation revoked.");
    }
  };

  const businessSettingsModules = [
    {
      title: "Billing & Subscriptions",
      description:
        "Manage subscription plans, Stripe billing portal, payment methods, and usage quotas.",
      href: `/${orgSlug}/settings/billing`,
      icon: CreditCard,
      status: `${planName} (${planStatus})`,
      statusColor: "text-green-700 bg-white border border-green-300",
    },
    {
      title: "API Keys & Webhooks",
      description: "Scoped REST v1 developer tokens, HMAC webhook signing, and endpoint docs.",
      href: `/${orgSlug}/settings/api-keys`,
      icon: Key,
      status: "REST v1 & Webhooks",
      statusColor: "text-black bg-white border border-zinc-200",
    },
    {
      title: "Privacy & GDPR Compliance",
      description:
        "Data subject access requests (DSAR), right-to-be-forgotten erasure, and audit exports.",
      href: `/${orgSlug}/settings/privacy`,
      icon: ShieldCheck,
      status: "GDPR / CCPA Ready",
      statusColor: "text-green-700 bg-white border border-green-300",
    },
  ];

  const diagnosticTools = [
    {
      title: "Observability & Telemetry",
      href: `/${orgSlug}/settings/observability`,
      icon: Activity,
    },
    { title: "Performance & Benchmarking", href: `/${orgSlug}/settings/performance`, icon: Gauge },
    { title: "Deployments & CI/CD", href: `/${orgSlug}/settings/deployments`, icon: GitBranch },
    { title: "QA Acceptance Suite", href: `/${orgSlug}/settings/qa`, icon: CheckCircle2 },
    { title: "Staged Launch Gates", href: `/${orgSlug}/settings/launch`, icon: Rocket },
    { title: "Growth & Cohort Analytics", href: `/${orgSlug}/settings/growth`, icon: TrendingUp },
  ];

  return (
    <div className="space-y-6 bg-white text-black">
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-lg bg-white border-2 border-green-500 px-4 py-3 text-sm text-green-700 shadow-xl max-w-md">
          <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-green-600" />
          <span className="font-semibold text-black break-all">{toastMessage}</span>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-zinc-200 pb-4 gap-3 bg-white">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-600">
              Workspace Settings
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-green-700 border border-green-300">
              Owner Admin Policy Active
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-black">
            Organization &amp; Store Settings
          </h1>
          <p className="text-xs text-zinc-600 mt-0.5">
            Manage store configuration, team invitations, billing plans, API credentials, and
            compliance.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSave}
          className="inline-flex items-center gap-2 rounded-lg bg-black px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm"
        >
          <Save className="h-4 w-4" />
          <span>Save Changes</span>
        </button>
      </div>

      {/* Primary Settings Tabs */}
      <div className="flex items-center gap-1.5 border-b border-zinc-200 pb-2 overflow-x-auto text-xs bg-white">
        <Link
          href={`/${orgSlug}/settings`}
          className="rounded-lg bg-black text-white px-3 py-1.5 font-bold whitespace-nowrap"
        >
          Overview &amp; Team
        </Link>
        <Link
          href={`/${orgSlug}/settings/billing`}
          className="rounded-lg bg-white text-black hover:bg-zinc-100 border border-zinc-200 px-3 py-1.5 font-semibold whitespace-nowrap"
        >
          Billing &amp; Plans
        </Link>
        <Link
          href={`/${orgSlug}/settings/api-keys`}
          className="rounded-lg bg-white text-black hover:bg-zinc-100 border border-zinc-200 px-3 py-1.5 font-semibold whitespace-nowrap"
        >
          API Keys &amp; Webhooks
        </Link>
        <Link
          href={`/${orgSlug}/settings/privacy`}
          className="rounded-lg bg-white text-black hover:bg-zinc-100 border border-zinc-200 px-3 py-1.5 font-semibold whitespace-nowrap"
        >
          Privacy &amp; GDPR
        </Link>
      </div>

      {/* Quick Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-zinc-500 font-semibold">
            <span>Current Subscription</span>
            <CreditCard className="h-4 w-4 text-black" />
          </div>
          <div className="mt-2 text-xl font-bold text-black">{planName}</div>
          <div className="mt-1 text-xs text-green-700 font-medium capitalize">
            Status: {planStatus}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-zinc-500 font-semibold">
            <span>Active Team Seats</span>
            <Users className="h-4 w-4 text-black" />
          </div>
          <div className="mt-2 text-xl font-bold text-black">{teamMembers.length} Members</div>
          <div className="mt-1 text-xs text-zinc-600 font-medium">
            {invitations.filter((i) => i.status === "pending").length} pending invite(s)
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-zinc-500 font-semibold">
            <span>Tenant Isolation</span>
            <Shield className="h-4 w-4 text-green-600" />
          </div>
          <div className="mt-2 text-xl font-bold text-black">RLS &amp; HMAC Enforced</div>
          <div className="mt-1 text-xs text-green-700 font-medium">
            Strict tenant-boundary verification
          </div>
        </div>
      </div>

      {/* Business Settings Modules */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {businessSettingsModules.map((mod) => {
          const Icon = mod.icon;
          return (
            <Link
              key={mod.title}
              href={mod.href}
              className="group rounded-xl border border-zinc-200 bg-white p-4 shadow-sm hover:border-black hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100 text-black group-hover:bg-black group-hover:text-white transition-colors">
                    <Icon className="h-4 w-4" />
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${mod.statusColor}`}
                  >
                    {mod.status}
                  </span>
                </div>
                <h3 className="mt-3 text-sm font-bold text-black">{mod.title}</h3>
                <p className="mt-1 text-xs text-zinc-600 leading-relaxed">{mod.description}</p>
              </div>
              <div className="mt-4 pt-3 border-t border-zinc-100 flex items-center justify-between text-xs font-bold text-black">
                <span>Configure</span>
                <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>
          );
        })}
      </div>

      {/* Two Column Section: Organization Details & Team Access */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b border-zinc-200 pb-3">
            <Building2 className="h-4 w-4 text-black" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-black">
              Store Configuration
            </h2>
          </div>

          <form onSubmit={handleSave} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-bold text-black mb-1">Organization Name</label>
                <input
                  type="text"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2.5 text-xs text-black focus:outline-none focus:border-black font-medium"
                />
              </div>

              <div>
                <label className="block font-bold text-black mb-1">Organization Slug</label>
                <input
                  type="text"
                  disabled
                  value={orgSlug}
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 text-xs text-zinc-600 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-bold text-black mb-1">Accounting Currency</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2.5 text-xs text-black focus:outline-none focus:border-black font-medium"
                >
                  <option value="USD">USD ($) - United States Dollar</option>
                  <option value="EUR">EUR (€) - Euro</option>
                  <option value="GBP">GBP (£) - British Pound</option>
                  <option value="CAD">CAD ($) - Canadian Dollar</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-black mb-1">Order Number Prefix</label>
                <input
                  type="text"
                  value={orderPrefix}
                  onChange={(e) => setOrderPrefix(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white p-2.5 text-xs text-black focus:outline-none focus:border-black font-mono font-medium"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-black mb-1">Operations Timezone</label>
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white p-2.5 text-xs text-black focus:outline-none focus:border-black font-medium"
              />
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                className="rounded-lg bg-black px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 transition-colors shadow-sm"
              >
                Save Store Configuration
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Active Staff Directory & Invitations */}
        <div className="lg:col-span-6 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-black" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-black">
                Team Members &amp; Invites
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setInviteOpen(!inviteOpen)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-black px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Invite Staff</span>
            </button>
          </div>

          {inviteOpen && (
            <form
              onSubmit={handleSendInvite}
              className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-3 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="email"
                  required
                  placeholder="teammate@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="rounded-lg border border-zinc-300 bg-white px-2.5 py-2 text-xs text-black"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="rounded-lg border border-zinc-300 bg-white px-2.5 py-2 text-xs text-black"
                >
                  <option value="manager">Store Manager</option>
                  <option value="fulfillment">Fulfillment Lead</option>
                  <option value="purchasing">Purchasing Planner</option>
                  <option value="support">Customer Support</option>
                  <option value="finance">Finance Controller</option>
                  <option value="marketing">Marketing Lead</option>
                  <option value="viewer">Read-Only Viewer</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setInviteOpen(false)}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-bold text-black"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-black px-3 py-1.5 text-xs font-bold text-white"
                >
                  Send Invite Link
                </button>
              </div>
            </form>
          )}

          {latestInviteLink && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50/60 p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-emerald-900">
                  Direct Staff Invite Link (Zero-Cost Shareable URL)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(latestInviteLink).catch(() => {});
                    showToast("Invite link copied to clipboard!");
                  }}
                  className="rounded bg-black px-2.5 py-1 text-[11px] font-bold text-white hover:bg-zinc-800"
                >
                  Copy Link
                </button>
              </div>
              <p className="font-mono text-[11px] text-zinc-700 break-all">{latestInviteLink}</p>
            </div>
          )}

          <div className="divide-y divide-zinc-100 max-h-[260px] overflow-y-auto">
            {teamMembers.map((member) => (
              <div key={member.email} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold text-black">
                    {member.name || member.fullName || member.full_name || member.email}
                  </p>
                  <p className="text-[11px] text-zinc-500 font-mono">{member.email}</p>
                </div>
                <div className="text-right">
                  <span className="rounded bg-white border border-zinc-200 px-1.5 py-0.5 text-[10px] font-bold text-black font-mono capitalize">
                    {String(member.role).replace("_", " ")}
                  </span>
                  <p className="text-[10px] text-green-700 font-semibold mt-0.5">
                    {member.status || "Active"}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {invitations.filter((i) => i.status === "pending").length > 0 && (
            <div className="pt-3 border-t border-zinc-200 space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Pending Invitations
              </span>
              {invitations
                .filter((i) => i.status === "pending")
                .map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-black">{inv.email}</p>
                      <p className="text-[10px] text-orange-600 font-semibold capitalize">
                        Role: {String(inv.role).replace("_", " ")} • Pending acceptance
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevokeInvite(inv.id)}
                      className="text-red-600 hover:underline inline-flex items-center gap-1 text-[11px] font-bold"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Revoke</span>
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Platform Diagnostics Bar (Cleanly Separated from Merchant Settings) */}
      <div className="rounded-xl border border-zinc-200 bg-white p-4">
        <button
          type="button"
          onClick={() => setDevToolsOpen(!devToolsOpen)}
          className="flex w-full items-center justify-between text-xs font-bold text-zinc-700 hover:text-black"
        >
          <span>Platform Engineering &amp; Diagnostics (Observability, QA, Launch Gates)</span>
          {devToolsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {devToolsOpen && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-4 mt-3 border-t border-zinc-100">
            {diagnosticTools.map((tool) => {
              const Icon = tool.icon;
              return (
                <Link
                  key={tool.title}
                  href={tool.href}
                  className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-black hover:border-black transition-colors"
                >
                  <Icon className="h-3.5 w-3.5 text-zinc-600 shrink-0" />
                  <span className="truncate">{tool.title}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
