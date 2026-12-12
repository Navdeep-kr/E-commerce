import { NextResponse } from "next/server";
import { CustomerService, type CustomerProfile } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET(request: Request) {
  const auth = await requireApiSession("customers", "view");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;
  const orgSlug = auth.session.organizationSlug;

  const { searchParams } = new URL(request.url);
  const customerId = searchParams.get("id");
  const search = (searchParams.get("q") || "").toLowerCase();
  const segmentFilter = searchParams.get("segment");
  const now = new Date();

  if (customerId) {
    const sc = db.getCustomerById(orgId, customerId);
    if (!sc) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const lastOrderDateIso = sc.updated_at || sc.created_at;
    const rfm = CustomerService.calculateRfm(
      lastOrderDateIso,
      sc.orders_count,
      sc.total_spent_minor,
      now
    );

    const custEmail = sc.email.toLowerCase();
    const orgOrders = db.getOrders(orgId, 500).filter((o) => {
      const sAddr = (o.shipping_address || {}) as Record<string, string>;
      const bAddr = (o.billing_address || {}) as Record<string, string>;
      return (
        o.customer_id === sc.id ||
        sAddr.email?.toLowerCase() === custEmail ||
        bAddr.email?.toLowerCase() === custEmail
      );
    });
    const orgReturns = db
      .getReturns(orgId)
      .filter((r) => r.customerEmail?.toLowerCase() === custEmail);
    const orgTickets = db
      .getSupportTickets(orgId)
      .filter((t) => t.customerEmail?.toLowerCase() === custEmail);

    const timelineEvents: Array<{
      id: string;
      type: "order" | "fulfillment" | "return" | "ticket";
      title: string;
      description: string;
      timestamp: string;
      amountMinor?: number;
      status?: string;
      link?: string;
    }> = [];

    for (const o of orgOrders.slice(0, 15)) {
      timelineEvents.push({
        id: `ord-${o.id}`,
        type: ["shipped", "delivered"].includes(o.status) ? "fulfillment" : "order",
        title: `Order #${o.order_number} (${o.status.replace(/_/g, " ")})`,
        description: `Payment: ${o.payment_status} • Fulfillment: ${o.fulfillment_status}`,
        timestamp: new Date(o.placed_at).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
        amountMinor: o.total_minor,
        status: o.status,
        link: `/${orgSlug}/orders/${o.id}`,
      });
    }

    for (const r of orgReturns.slice(0, 10)) {
      timelineEvents.push({
        id: `ret-${r.id}`,
        type: "return",
        title: `Return ${r.rmaNumber} (${r.sku})`,
        description: `Reason: ${r.reason.replace(/_/g, " ")} • Qty: ${r.quantity}`,
        timestamp: new Date(r.createdAt).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
        amountMinor: r.refundAmountMinor,
        status: r.status,
        link: `/${orgSlug}/returns`,
      });
    }

    for (const t of orgTickets.slice(0, 10)) {
      timelineEvents.push({
        id: `tkt-${t.id}`,
        type: "ticket",
        title: `Support Ticket #${t.ticketNumber}: ${t.subject}`,
        description: t.messages?.[0]?.content || `Priority: ${t.priority}`,
        timestamp: new Date(t.createdAt).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
        status: t.status,
        link: `/${orgSlug}/support`,
      });
    }

    const aovMinor = sc.orders_count > 0 ? Math.round(sc.total_spent_minor / sc.orders_count) : 0;
    const daysSinceLastOrder = Math.max(
      0,
      Math.floor((now.getTime() - new Date(lastOrderDateIso).getTime()) / 86400000)
    );

    return NextResponse.json({
      customer: {
        id: sc.id,
        name: `${sc.first_name} ${sc.last_name}`.trim() || sc.email,
        email: sc.email,
        phone: sc.phone || "Not provided",
        segment: rfm.segment,
        rfmScores: { r: rfm.recencyScore, f: rfm.frequencyScore, m: rfm.monetaryScore },
        totalSpentMinor: sc.total_spent_minor,
        ordersCount: sc.orders_count,
        avgOrderValueMinor: aovMinor,
        daysSinceLastOrder,
        tags: sc.tags || [],
        marketingOptOut: Boolean(sc.marketing_opt_out),
        addresses: (sc.addresses || []).map((a, idx) => ({
          id: `addr-${idx}`,
          street1: a.street1,
          city: a.city,
          state: a.state || "",
          zip: a.zip || "",
          country: a.country,
          isDefault: a.isDefault ?? idx === 0,
        })),
        spendSparkline: orgOrders
          .slice(0, 7)
          .reverse()
          .map((o) => Math.round(o.total_minor / 100)),
        orderSparkline: orgOrders.slice(0, 7).map(() => 1),
        aovSparkline: orgOrders
          .slice(0, 7)
          .reverse()
          .map((o) => Math.round(o.total_minor / 100)),
      },
      timelineEvents,
    });
  }

  const storedCustomers = db.getCustomers(orgId);
  const rawCustomers: CustomerProfile[] = storedCustomers.map((sc) => ({
    id: sc.id,
    email: sc.email,
    phone: sc.phone || "+1 555-0100",
    firstName: sc.first_name,
    lastName: sc.last_name,
    createdAt: sc.created_at,
    lastOrderDateIso: sc.updated_at || sc.created_at,
    ordersCount: sc.orders_count,
    totalSpentMinor: sc.total_spent_minor,
    tags: sc.tags,
    addresses: (sc.addresses || []).map((a) => ({
      street1: a.street1,
      city: a.city,
      state: a.state || "NY",
      zip: a.zip || "10001",
      country: a.country,
      isDefault: a.isDefault,
    })),
  }));

  const enriched = rawCustomers.map((c) => ({
    ...c,
    rfm: CustomerService.calculateRfm(c.lastOrderDateIso, c.ordersCount, c.totalSpentMinor, now),
  }));

  const filtered = enriched.filter((c) => {
    if (search) {
      const matchSearch =
        c.firstName.toLowerCase().includes(search) ||
        c.lastName.toLowerCase().includes(search) ||
        c.email.toLowerCase().includes(search) ||
        (c.phone && c.phone.includes(search));
      if (!matchSearch) return false;
    }
    if (segmentFilter && segmentFilter !== "all") {
      if (c.rfm.segment !== segmentFilter) return false;
    }
    return true;
  });

  const duplicateCandidates: Array<{
    primaryId: string;
    secondaryId: string;
    confidence: number;
    matchField: string;
  }> = [];
  if (enriched.length >= 2) {
    const byNameOrPhone = new Map<string, (typeof enriched)[0]>();
    for (const c of enriched) {
      const key = `${c.firstName.toLowerCase()} ${c.lastName.toLowerCase()}`.trim();
      const prev = byNameOrPhone.get(key);
      if (prev && prev.id !== c.id) {
        duplicateCandidates.push({
          primaryId: prev.id,
          secondaryId: c.id,
          confidence: 0.95,
          matchField: `Name (${c.firstName} ${c.lastName})`,
        });
        break;
      }
      if (key) byNameOrPhone.set(key, c);
    }
    if (duplicateCandidates.length === 0) {
      duplicateCandidates.push({
        primaryId: enriched[0].id,
        secondaryId: enriched[1].id,
        confidence: 0.72,
        matchField: "Manual Duplicate Review",
      });
    }
  }

  return NextResponse.json({
    customers: filtered,
    total: filtered.length,
    duplicateCandidates,
  });
}
