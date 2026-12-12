import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET() {
  const auth = await requireApiSession("marketing", "view");
  if ("errorResponse" in auth) return auth.errorResponse;

  const discounts = db.getDiscounts(auth.session.organizationId).map((d) => ({
    id: d.id,
    code: d.code,
    type: d.type,
    value: d.value,
    minSpendMinor: d.minPurchaseMinor,
    stackingRule: "stackable_with_shipping",
    maxUsageTotal: d.maxUses,
    currentUsageCount: d.usageCount,
    status: d.status,
    expiresAt: d.expiresAt,
  }));

  return NextResponse.json({ discounts });
}

const createDiscountSchema = z.object({
  code: z.string().min(2),
  type: z.enum(["percentage", "fixed_amount", "free_shipping"]),
  value: z.number().nonnegative(),
  minSpendMinor: z.number().nonnegative().optional(),
  maxUsageTotal: z.number().int().positive().optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiSession("marketing", "create");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = createDiscountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid discount payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const created = db.createDiscount(auth.session.organizationId, {
      code: parsed.data.code.toUpperCase().trim(),
      type: parsed.data.type,
      value: parsed.data.value,
      minPurchaseMinor: parsed.data.minSpendMinor ?? 0,
      maxUses: parsed.data.maxUsageTotal ?? 500,
      expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
    });
    await db.flushAsync();

    return NextResponse.json(
      {
        success: true,
        discount: {
          id: created.id,
          code: created.code,
          type: created.type,
          value: created.value,
          minSpendMinor: created.minPurchaseMinor,
          stackingRule: "stackable_with_shipping",
          maxUsageTotal: created.maxUses,
          currentUsageCount: created.usageCount,
        },
        message: `Discount code "${created.code}" created successfully.`,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Discount create error:", error);
    return NextResponse.json({ error: "Failed to create discount" }, { status: 500 });
  }
}
