import { NextResponse } from "next/server";
import { z } from "zod";
import { OutboundWebhookService } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

const AVAILABLE_TOPICS = [
  "order.created",
  "order.shipped",
  "order.cancelled",
  "inventory.adjusted",
  "return.received",
  "customer.created",
];

export async function GET() {
  const auth = await requireApiSession("settings", "view");
  if ("errorResponse" in auth) return auth.errorResponse;

  const subscriptions = db.getOutboundWebhooks(auth.session.organizationId).map((w) => ({
    id: w.id,
    targetUrl: w.target_url,
    secret: w.secret,
    subscribedEvents: w.subscribed_events,
    enabled: w.enabled,
    createdAtIso: w.created_at,
  }));

  return NextResponse.json({
    subscriptions,
    availableTopics: AVAILABLE_TOPICS,
  });
}

const registerWebhookSchema = z.object({
  targetUrl: z.string().url(),
  events: z.array(z.string()).min(1),
  secret: z.string().min(16).optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiSession("settings", "create");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = await request.json();

    if (body.action === "ping") {
      const secret = body.secret || "whsec_client_secret_998124";
      const pingEvent = JSON.stringify({
        event: "ping",
        organizationId: auth.session.organizationId,
        message: "Storefront Ops webhook handshake verification",
        timestamp: new Date().toISOString(),
      });

      const signed = OutboundWebhookService.signPayload(pingEvent, secret);

      return NextResponse.json({
        success: true,
        headerName: "X-Storefront-Signature",
        headerValue: signed.headerValue,
        payload: JSON.parse(pingEvent),
        message: "Webhook ping payload signed with HMAC-SHA256.",
      });
    }

    const parsed = registerWebhookSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid webhook payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const created = db.createOutboundWebhook(auth.session.organizationId, parsed.data);
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      subscription: {
        id: created.id,
        targetUrl: created.target_url,
        secret: created.secret,
        subscribedEvents: created.subscribed_events,
        enabled: created.enabled,
        createdAtIso: created.created_at,
      },
      message: `Outbound webhook registered for ${created.target_url}.`,
    });
  } catch (error: unknown) {
    console.error("Webhook API error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to manage webhook" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const auth = await requireApiSession("settings", "delete");
  if ("errorResponse" in auth) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing webhook id" }, { status: 400 });
  }

  const deleted = db.deleteOutboundWebhook(auth.session.organizationId, id);
  if (!deleted) {
    return NextResponse.json({ error: "Webhook subscription not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
