import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { CommunicationService } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

const commsService = new CommunicationService();

const optOutSchema = z.object({
  customerId: z.string().min(1),
  marketingOptOut: z.boolean(),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiSession();
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const json = await req.json();
    const parsed = optOutSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { customerId, marketingOptOut } = parsed.data;
    const dbCust = db.updateCustomerMarketingOptOut(
      auth.session.organizationId,
      customerId,
      marketingOptOut
    );
    const updated = commsService.syncMarketingOptOut(customerId, marketingOptOut);
    if (dbCust) {
      await db.flushAsync();
    }

    return NextResponse.json({
      success: true,
      persisted: Boolean(dbCust),
      message: `Omnichannel preferences updated. Marketing opt-out: ${marketingOptOut}. Transactional notifications remain active.`,
      preferences: updated,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update preferences" },
      { status: 500 }
    );
  }
}
