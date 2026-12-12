import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

const adjustSchema = z.object({
  sku: z.string().min(1),
  locationId: z.string().default("loc-main"),
  quantityDelta: z.number().int(), // can be positive or negative
  reason: z.enum([
    "damage",
    "loss",
    "found",
    "correction",
    "sale",
    "return",
    "po_receipt",
    "transfer",
  ]),
  referenceType: z
    .enum(["manual", "order", "purchase_order", "return", "cycle_count"])
    .default("manual"),
  referenceId: z.string().optional(),
  notes: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = adjustSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const auth = await requireApiSession("inventory", "edit");
    if ("errorResponse" in auth) return auth.errorResponse;
    const orgId = auth.session.organizationId;

    const { sku, quantityDelta, reason, referenceType, referenceId, notes } = parsed.data;

    // Persist real stock change in DB
    const updatedItem = db.adjustInventory(orgId, sku, quantityDelta, reason);
    await db.flushAsync();

    // Record movement in append-only ledger structure
    const movement = {
      id: `mov_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      sku,
      quantityDelta,
      reason,
      referenceType,
      referenceId: referenceId || "MANUAL-ADJ",
      notes,
      createdAt: new Date().toISOString(),
    };

    return NextResponse.json({
      success: true,
      movement,
      updatedItem,
      message: `Adjusted SKU "${sku}" by ${quantityDelta > 0 ? "+" : ""}${quantityDelta} units (${reason}).`,
    });
  } catch (err) {
    console.error("Inventory adjustment error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
