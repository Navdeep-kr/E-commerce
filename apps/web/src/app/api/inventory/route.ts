import { NextResponse } from "next/server";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET(request: Request) {
  try {
    const auth = await requireApiSession("inventory", "view");
    if ("errorResponse" in auth) return auth.errorResponse;
    const orgId = auth.session.organizationId;

    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.toLowerCase() || "";
    const status = searchParams.get("status");

    const inventory = db.getInventory(orgId);

    let filtered = inventory.map((item) => ({
      id: item.id,
      sku: item.sku,
      title: item.title,
      locationName: item.location_name,
      binLocation: item.bin_location,
      onHand: item.on_hand,
      committed: item.committed,
      available: item.available,
      incoming: item.incoming,
      reorderPoint: item.reorder_point,
      daysOfStock: item.days_of_stock,
      status: item.status,
    }));

    if (q) {
      filtered = filtered.filter(
        (i) => i.sku.toLowerCase().includes(q) || i.title.toLowerCase().includes(q)
      );
    }

    if (status && status !== "all") {
      filtered = filtered.filter((i) => i.status === status);
    }

    return NextResponse.json({
      items: filtered,
      total: filtered.length,
    });
  } catch (error: unknown) {
    console.error("Inventory GET error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch inventory" },
      { status: 500 }
    );
  }
}
