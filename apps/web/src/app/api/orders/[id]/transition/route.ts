import { NextResponse } from "next/server";
import { z } from "zod";
import { OrderStateMachine, type OrderStatus } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

const transitionSchema = z.object({
  currentStatus: z.string(),
  toStatus: z.string(),
  reason: z.string().optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiSession("orders", "edit");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = transitionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid transition payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const { currentStatus, toStatus, reason } = parsed.data;

    OrderStateMachine.validateTransition({
      orderId: id,
      fromStatus: currentStatus as OrderStatus,
      toStatus: toStatus as OrderStatus,
      actorId: auth.session.userId,
      actorRole: auth.session.role,
      reason,
    });

    const updated = db.saveOrderMetadata(orgId, id, (meta, order) => {
      order.status = toStatus as OrderStatus;
      if (toStatus === "shipped" || toStatus === "delivered") {
        order.fulfillment_status = "fulfilled";
      }
      meta.timeline.unshift({
        id: `ev-${Date.now()}`,
        event: `Status transitioned from ${currentStatus.replace(/_/g, " ")} to ${toStatus.replace(/_/g, " ")}`,
        time: "Just now",
        user: auth.session.fullName,
      });
    });

    if (!updated) {
      return NextResponse.json({ error: "Order not found in this organization" }, { status: 404 });
    }
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      orderId: updated.order.id,
      previousStatus: currentStatus,
      newStatus: toStatus,
      message: `Order ${updated.order.order_number} successfully transitioned from ${currentStatus} to ${toStatus}.`,
    });
  } catch (error: unknown) {
    const err = error as Error;
    return NextResponse.json({ error: err.message }, { status: 422 });
  }
}
