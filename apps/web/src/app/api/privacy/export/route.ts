import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PrivacyComplianceService, type MutablePrivacyDatasets } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

const privacyService = new PrivacyComplianceService();

const exportSchema = z.object({
  customerId: z.string().min(1),
  organizationId: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiSession("settings", "export");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  try {
    const json = await req.json();
    const parsed = exportSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid export request payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const cust = db.getCustomerById(orgId, parsed.data.customerId);
    if (!cust) {
      return NextResponse.json({ error: "Customer not found in this workspace" }, { status: 404 });
    }

    const email = cust.email.toLowerCase();
    const orgOrders = db.getOrders(orgId, 500).filter((o) => {
      const sAddr = (o.shipping_address || {}) as Record<string, unknown>;
      const bAddr = (o.billing_address || {}) as Record<string, unknown>;
      return (
        o.customer_id === cust.id ||
        String(sAddr.email || "").toLowerCase() === email ||
        String(bAddr.email || "").toLowerCase() === email
      );
    });

    const orgTickets = db
      .getSupportTickets(orgId)
      .filter((t) => t.customerEmail?.toLowerCase() === email);

    const dataset: MutablePrivacyDatasets = {
      customers: [
        {
          id: cust.id,
          organizationId: orgId,
          name: `${cust.first_name} ${cust.last_name}`.trim() || cust.email,
          email: cust.email,
          phone: cust.phone || "",
          addresses: cust.addresses || [],
          tags: cust.tags || [],
        },
      ],
      orders: orgOrders.map((o) => {
        const sAddr = (o.shipping_address || {}) as Record<string, unknown>;
        return {
          id: o.id,
          organizationId: orgId,
          customerId: cust.id,
          customerName: `${cust.first_name} ${cust.last_name}`.trim(),
          customerEmail: cust.email,
          shippingAddress: [sAddr.address1, sAddr.city, sAddr.country].filter(Boolean).join(", "),
          totalCents: o.total_minor,
          financialStatus: o.payment_status,
        };
      }),
      tickets: orgTickets.map((t) => ({
        id: t.id,
        organizationId: orgId,
        customerId: cust.id,
        requesterName: t.customerName,
        messages: t.messages.map((m) => ({ sender: m.role, body: m.content })),
      })),
      communications: [],
    };

    const exportPackage = privacyService.generateCustomerDataExport(orgId, cust.id, dataset);
    if (!exportPackage) {
      return NextResponse.json({ error: "Customer export failed" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      exportPackage,
      generatedAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to export customer data" },
      { status: 500 }
    );
  }
}
