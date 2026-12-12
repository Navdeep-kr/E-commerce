import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@storefront-ops/db";
import { defaultEventBus } from "@storefront-ops/jobs";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET() {
  const auth = await requireApiSession("integrations", "view");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const events = db.getStockSyncEvents(orgId, 100);
  const outageActive = db.getChannelStockOutage(orgId);
  const stores = db
    .getStores(orgId)
    .filter((s) => s.status === "connected" && !["stripe", "carrier"].includes(s.platform));

  return NextResponse.json({
    events,
    outageActive,
    summary: {
      totalSynced: events.filter((e) => e.status === "synced").length,
      queuedRetryCount: events.filter((e) => e.status === "queued_retry").length,
      protectedChannelsCount: stores.filter((s) => s.stock_sync_enabled !== false).length,
      lastBroadcastAt: events[0]?.synced_at || events[0]?.created_at || null,
    },
  });
}

const stockSyncActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("broadcast_all"),
    storeId: z.string().optional(),
  }),
  z.object({
    action: z.literal("retry_pending"),
    eventId: z.string().optional(),
  }),
  z.object({
    action: z.literal("set_outage"),
    active: z.boolean(),
  }),
  z.object({
    action: z.literal("update_store_settings"),
    storeId: z.string().min(1),
    stockSyncEnabled: z.boolean().optional(),
    safetyBuffer: z.number().int().min(0).max(500).optional(),
  }),
]);

export async function POST(request: Request) {
  const auth = await requireApiSession("integrations", "edit");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  try {
    const body = await request.json();
    const parsed = stockSyncActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid stock sync action payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const data = parsed.data;

    if (data.action === "broadcast_all") {
      const pushed = db.broadcastAllSkusToChannels(orgId, data.storeId);
      await db.flushAsync();
      await defaultEventBus.publish({
        id: `stock-sync-${orgId}-${Date.now()}`,
        name: "stock.synced",
        organizationId: orgId,
        timestamp: new Date().toISOString(),
        data: { pushedCount: pushed.length, storeId: data.storeId ?? null },
      });
      return NextResponse.json({
        success: true,
        pushedCount: pushed.length,
        message:
          pushed.length > 0
            ? `Broadcasted ${pushed.length} SKU stock update(s) across connected sales channels.`
            : "No inventory-enabled connected channels found to broadcast.",
      });
    }

    if (data.action === "retry_pending") {
      const result = db.retryStockSyncEvents(orgId, data.eventId);
      await db.flushAsync();
      return NextResponse.json({
        success: true,
        flushedCount: result.flushedCount,
        remainingQueued: result.remainingQueued,
        message:
          result.flushedCount > 0
            ? `Flushed ${result.flushedCount} queued stock sync update(s).`
            : result.remainingQueued > 0
              ? "Outage mode is active — restore network connection to flush queue."
              : "No queued stock updates pending.",
      });
    }

    if (data.action === "set_outage") {
      const result = db.setChannelStockOutage(orgId, data.active);
      await db.flushAsync();
      return NextResponse.json({
        success: true,
        outageActive: result.outageActive,
        flushedCount: result.flushedCount,
        message: result.outageActive
          ? "Simulated outage enabled: outgoing stock broadcasts will queue safely for retry."
          : `Network restored${result.flushedCount > 0 ? ` & flushed ${result.flushedCount} queued stock sync(s)!` : "."}`,
      });
    }

    if (data.action === "update_store_settings") {
      const updated = db.updateStoreSyncSettings(orgId, data.storeId, {
        stockSyncEnabled: data.stockSyncEnabled,
        safetyBuffer: data.safetyBuffer,
      });
      if (!updated) {
        return NextResponse.json({ error: "Store not found" }, { status: 404 });
      }
      await db.flushAsync();
      return NextResponse.json({
        success: true,
        store: updated,
        message: `Updated stock sync settings for ${updated.name} (Buffer: ${updated.safety_buffer ?? 0} units, Auto-Sync: ${updated.stock_sync_enabled !== false ? "ON" : "OFF"}).`,
      });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    console.error("Stock sync POST error:", err);
    return NextResponse.json({ error: "Failed to process stock sync operation" }, { status: 500 });
  }
}
