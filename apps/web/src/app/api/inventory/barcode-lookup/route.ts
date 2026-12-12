import { NextResponse } from "next/server";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET(request: Request) {
  const auth = await requireApiSession("inventory", "view");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code")?.trim().toUpperCase();

  if (!code) {
    return NextResponse.json({ error: "Missing code parameter" }, { status: 400 });
  }

  const inventory = db.getInventory(orgId);
  const products = db.getProducts(orgId);
  const match = inventory.find(
    (i) => i.sku.toUpperCase() === code || i.sku.toUpperCase().includes(code)
  );
  const prod = products.find((p) => p.sku.toUpperCase() === (match?.sku.toUpperCase() || code));

  if (!match) {
    return NextResponse.json(
      { found: false, code, message: `No SKU matching "${code}" found in inventory.` },
      { status: 404 }
    );
  }

  return NextResponse.json({
    found: true,
    item: {
      sku: match.sku,
      barcode: `890${match.sku.slice(0, 6)}`,
      title: match.title,
      locationName: match.location_name,
      binLocation: match.bin_location,
      onHand: match.on_hand,
      committed: match.committed,
      available: match.available,
      reorderPoint: match.reorder_point,
      unitPriceMinor: prod?.price_minor ?? 4500,
      unitCostMinor: prod?.cost_minor ?? 1800,
    },
  });
}
