import { NextResponse } from "next/server";
import { z } from "zod";
import { CustomerService, type CustomerProfile } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

const mergeSchema = z.object({
  primaryId: z.string().min(1),
  secondaryId: z.string().min(1),
  primaryProfile: z.object({
    id: z.string(),
    email: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    createdAt: z.string(),
    lastOrderDateIso: z.string().optional(),
    ordersCount: z.number(),
    totalSpentMinor: z.number(),
    tags: z.array(z.string()),
    addresses: z.array(z.any()),
  }),
  secondaryProfile: z.object({
    id: z.string(),
    email: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    createdAt: z.string(),
    lastOrderDateIso: z.string().optional(),
    ordersCount: z.number(),
    totalSpentMinor: z.number(),
    tags: z.array(z.string()),
    addresses: z.array(z.any()),
  }),
});

export async function POST(request: Request) {
  const auth = await requireApiSession("customers", "edit");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = mergeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid merge payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const { primaryId, secondaryId, primaryProfile, secondaryProfile } = parsed.data;

    const dbMerged = db.mergeCustomers(auth.session.organizationId, primaryId, secondaryId);
    const mergeResult = CustomerService.mergeProfiles(
      primaryProfile as CustomerProfile,
      secondaryProfile as CustomerProfile
    );
    if (dbMerged) {
      await db.flushAsync();
    }

    const updatedPrimary = dbMerged
      ? {
          ...mergeResult.updatedPrimary,
          ordersCount: dbMerged.mergedPrimary.orders_count,
          totalSpentMinor: dbMerged.mergedPrimary.total_spent_minor,
          tags: dbMerged.mergedPrimary.tags,
        }
      : mergeResult.updatedPrimary;

    return NextResponse.json({
      success: true,
      persisted: Boolean(dbMerged),
      mergedProfile: updatedPrimary,
      archivedProfile: mergeResult.archivedSecondary,
      message: `Successfully merged "${secondaryProfile.email}" into "${primaryProfile.email}". Combined ${updatedPrimary.ordersCount} orders and $${(updatedPrimary.totalSpentMinor / 100).toFixed(2)} total spend.`,
    });
  } catch (error) {
    console.error("Merge error:", error);
    return NextResponse.json({ error: "Failed to merge customer profiles" }, { status: 500 });
  }
}
