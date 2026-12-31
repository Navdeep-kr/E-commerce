import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@storefront-ops/db";
import { ShopifyAdapter, WooCommerceAdapter } from "@storefront-ops/integrations";
import { defaultEventBus } from "@storefront-ops/jobs";
import { requireApiSession } from "@/lib/auth/session-server";

function isLiveCredential(token?: string): token is string {
  return Boolean(token && token.trim().length > 8 && !token.toLowerCase().includes("mock"));
}

async function dispatchLiveStoreStockPush(
  orgId: string,
  events: Array<{
    store_id: string;
    platform: string;
    sku: string;
    pushed_quantity: number;
    status: string;
  }>
): Promise<{ liveUpdated: number; liveErrors: string[] }> {
  const synced = events.filter((e) => e.status === "synced");
  if (synced.length === 0) return { liveUpdated: 0, liveErrors: [] };

  const stores = db.getStores(orgId);
  const byStore = new Map<string, typeof synced>();
  for (const ev of synced) {
    const list = byStore.get(ev.store_id) || [];
    list.push(ev);
    byStore.set(ev.store_id, list);
  }

  let liveUpdated = 0;
  const liveErrors: string[] = [];

  for (const [storeId, storeEvents] of byStore.entries()) {
    const store = stores.find((s) => s.id === storeId);
    if (!store || !isLiveCredential(store.api_key)) continue;

    const updates = storeEvents.map((e) => ({
      sku: e.sku,
      availableStock: e.pushed_quantity,
    }));

    if (store.platform === "shopify" && store.shop_domain) {
      const adapter = new ShopifyAdapter({
        shopDomain: store.shop_domain,
        accessToken: store.api_key,
      });
      const res = await adapter.pushStockLevels(updates);
      liveUpdated += res.updatedCount;
      liveErrors.push(...res.errors);
    } else if (store.platform === "woocommerce" && store.store_url) {
      const [consumerKey = "", consumerSecret = ""] = store.api_key.split(":");
      if (consumerKey && consumerSecret) {
        const adapter = new WooCommerceAdapter({
          siteUrl: store.store_url,
          consumerKey,
          consumerSecret,
          webhookSecret: "",
        });
        const res = await adapter.pushStockLevels(updates);
        liveUpdated += res.updatedCount;
        liveErrors.push(...res.errors);
      }
    }
  }

  return { liveUpdated, liveErrors };
}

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
      const liveDispatch = await dispatchLiveStoreStockPush(orgId, pushed);
      await db.flushAsync();
      await defaultEventBus.publish({
        id: `stock-sync-${orgId}-${Date.now()}`,
        name: "stock.synced",
        organizationId: orgId,
        timestamp: new Date().toISOString(),
        data: {
          pushedCount: pushed.length,
          liveUpdated: liveDispatch.liveUpdated,
          storeId: data.storeId ?? null,
        },
      });
      return NextResponse.json({
        success: true,
        pushedCount: pushed.length,
        liveUpdated: liveDispatch.liveUpdated,
        liveErrors: liveDispatch.liveErrors,
        message:
          pushed.length > 0
            ? `Broadcasted ${pushed.length} SKU stock update(s)${liveDispatch.liveUpdated > 0 ? ` (${liveDispatch.liveUpdated} pushed to live store API)` : ""}.`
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
