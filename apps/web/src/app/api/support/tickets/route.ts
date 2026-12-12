import { NextResponse } from "next/server";
import { z } from "zod";
import { SupportService } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET() {
  const auth = await requireApiSession("support", "view");
  if ("errorResponse" in auth) return auth.errorResponse;

  const now = new Date();
  const tickets = db.getSupportTickets(auth.session.organizationId);

  const enriched = tickets.map((t) => {
    const urgency = SupportService.getSlaUrgency(t.firstResponseDueIso, now);
    return {
      ...t,
      slaUrgency: urgency.status,
      minutesRemaining: urgency.minutesRemaining,
    };
  });

  return NextResponse.json({ tickets: enriched });
}

const macroSchema = z.object({
  template: z.string().min(1),
  variables: z.record(z.string(), z.union([z.string(), z.number()])),
});

const replySchema = z.object({
  action: z.enum(["reply", "refund", "cancel_restock", "resolve"]),
  ticketId: z.string().min(1),
  content: z.string().min(1),
  orderNumber: z.string().optional(),
  amountMinor: z.number().int().nonnegative().optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiSession("support", "edit");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  try {
    const body = await request.json();

    if (body.action) {
      const parsedReply = replySchema.safeParse(body);
      if (!parsedReply.success) {
        return NextResponse.json({ error: "Invalid ticket action payload" }, { status: 400 });
      }
      const { action, ticketId, content, orderNumber, amountMinor } = parsedReply.data;
      const role = action === "reply" ? "agent" : "system";
      const newStatus = action === "resolve" ? "resolved" : undefined;
      const updatedTicket = db.replySupportTicket(
        orgId,
        ticketId,
        content,
        auth.session.fullName,
        role,
        newStatus
      );

      if (action === "refund" && orderNumber && amountMinor) {
        db.saveOrderMetadata(orgId, orderNumber, (meta, order) => {
          meta.refunded_minor += amountMinor;
          order.payment_status =
            meta.refunded_minor >= order.total_minor ? "refunded" : "partially_refunded";
          meta.timeline.unshift({
            id: `ev-${Date.now()}`,
            event: `Refunded $${(amountMinor / 100).toFixed(2)} via Support Desk`,
            time: "Just now",
            user: auth.session.fullName,
          });
        });
        db.recordLedgerTransaction(orgId, {
          entryNumber: `JE-SUP-REF-${Date.now().toString().slice(-4)}`,
          occurredAtIso: new Date().toISOString(),
          description: `Support Desk Refund (${orderNumber})`,
          category: "refund",
          lines: [
            {
              accountId: "403",
              accountName: "Returns & Allowances",
              debitMinor: amountMinor,
              creditMinor: 0,
            },
            {
              accountId: "101",
              accountName: "Stripe Settlement Account",
              debitMinor: 0,
              creditMinor: amountMinor,
            },
          ],
        });
      }
      await db.flushAsync();

      return NextResponse.json({ success: true, ticket: updatedTicket });
    }

    const parsed = macroSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid macro template payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const { template, variables } = parsed.data;
    const interpolated = SupportService.interpolateMacro(template, variables);

    return NextResponse.json({
      success: true,
      interpolatedMessage: interpolated,
    });
  } catch (error) {
    console.error("Support POST error:", error);
    return NextResponse.json({ error: "Failed to process support action" }, { status: 500 });
  }
}
