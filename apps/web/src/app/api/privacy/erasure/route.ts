import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

const erasureSchema = z.object({
  customerId: z.string().min(1),
  organizationId: z.string().optional(),
  reason: z.string().min(5),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiSession("settings", "edit");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  try {
    const json = await req.json();
    const parsed = erasureSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid erasure request payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { customerId, reason } = parsed.data;
    const outcome = db.eraseCustomerPii(orgId, customerId, reason);
    if (!outcome) {
      return NextResponse.json({ error: "Customer not found in this workspace" }, { status: 404 });
    }

    await db.flushAsync();

    return NextResponse.json({
      success: true,
      message: `GDPR erasure completed permanently for customer ${outcome.erasedCustomerId}. PII scrubbed across ${outcome.redactedOrders} order(s) and ${outcome.redactedTickets} support ticket(s).`,
      result: {
        ...outcome,
        reason,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to execute GDPR erasure" },
      { status: 500 }
    );
  }
}
