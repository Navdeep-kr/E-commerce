import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET() {
  const auth = await requireApiSession();
  if ("errorResponse" in auth) return auth.errorResponse;
  const org = db.getOrganizationById(auth.session.organizationId);
  if (!org) {
    return NextResponse.json({ error: "Organization not found" }, { status: 404 });
  }

  const stores = db.getStores(org.id);
  const locations = db.getLocations(org.id);
  const productsCount = db.getProducts(org.id).length;
  const ordersCount = db.getOrders(org.id, 100).length;

  return NextResponse.json({
    organization: org,
    onboarding: {
      hasStores: stores.length > 0,
      hasProducts: productsCount > 0,
      hasOrders: ordersCount > 0,
      hasLocations: locations.length > 0,
    },
    stores,
    locations,
  });
}

const updateOrgSchema = z.object({
  name: z.string().min(2).optional(),
  defaultCurrency: z.string().length(3).optional(),
  timezone: z.string().min(2).optional(),
});

export async function PATCH(request: Request) {
  const auth = await requireApiSession("settings", "edit");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = updateOrgSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid organization settings payload" }, { status: 400 });
    }

    const updated = db.updateOrganization(auth.session.organizationId, {
      name: parsed.data.name,
      default_currency: parsed.data.defaultCurrency,
      reporting_currency: parsed.data.defaultCurrency,
      timezone: parsed.data.timezone,
    });

    if (!updated) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 });
    }
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      organization: updated,
      message: "Organization settings saved successfully.",
    });
  } catch (err) {
    console.error("Update org error:", err);
    return NextResponse.json({ error: "Failed to save organization settings" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireApiSession("settings", "edit");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    if (body.action === "load_sample_data") {
      db.seedSampleWorkspace(auth.session.organizationId);
      await db.flushAsync();
      return NextResponse.json({
        success: true,
        message: "Sample store catalog, inventory, and orders loaded.",
      });
    }
    if (body.action === "clear_sample_data") {
      db.clearWorkspaceOperationalData(auth.session.organizationId);
      await db.flushAsync();
      return NextResponse.json({ success: true, message: "Workspace reset to clean empty state." });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    console.error("Workspace data action error:", err);
    return NextResponse.json({ error: "Failed to update workspace data" }, { status: 500 });
  }
}
