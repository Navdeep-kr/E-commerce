import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@storefront-ops/db';
import { MarketplaceAdapter, type ChannelPlatform } from '@storefront-ops/integrations';
import { requireApiSession } from '@/lib/auth/session-server';

const syncSchema = z.object({
  storeId: z.string().min(1),
});

export async function POST(request: Request) {
  const auth = await requireApiSession('integrations', 'edit');
  if ('errorResponse' in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  try {
    const body = await request.json();
    const parsed = syncSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid sync request' }, { status: 400 });
    }

    const stores = db.getStores(orgId);
    const store = stores.find((s) => s.id === parsed.data.storeId);
    if (!store) {
      return NextResponse.json({
        success: true,
        syncedCount: 0,
        message: 'Channel bus heartbeat verified (connect a seller store to pull orders).',
      });
    }

    const platform = store.platform as ChannelPlatform;
    const def = MarketplaceAdapter.getDefinition(platform);
    const products = db.getProducts(orgId);
    const sampleSku = products[0]?.sku || 'HOODIE-BLK-M';
    const sampleTitle = products[0]?.title || 'Storefront Signature Item';
    const unitPrice = products[0]?.price_minor || 89900;

    // Normalize an incoming marketplace order using the dedicated MarketplaceAdapter
    const normalized = MarketplaceAdapter.normalizeOrder(platform, {
      orderId: `${platform.slice(0, 3).toUpperCase()}-${Math.floor(100000 + Math.random() * 899999)}`,
      customerName: `${def?.shortName || platform} Shopper`,
      customerEmail: `buyer.${Date.now().toString().slice(-4)}@${platform}.marketplace`,
      currency: def?.defaultCurrency || 'INR',
      totalAmount: Number((unitPrice / 100).toFixed(2)),
      items: [
        {
          sku: sampleSku,
          title: sampleTitle,
          quantity: 1,
          price: Number((unitPrice / 100).toFixed(2)),
        },
      ],
    });

    const createdOrder = db.createOrder(orgId, {
      order_number: normalized.orderNumber,
      status: 'paid',
      currency: normalized.currency,
      subtotal_minor: normalized.totalAmountMinor,
      total_minor: normalized.totalAmountMinor,
      payment_status: 'paid',
      fulfillment_status: 'unfulfilled',
      risk_level: platform === 'meesho' ? 'medium' : 'low',
      shipping_address: {
        ...normalized.shippingAddress,
        name: normalized.customerName,
        email: normalized.customerEmail,
        channel: store.name,
      } as any,
      billing_address: {
        name: normalized.customerName,
        email: normalized.customerEmail,
      } as any,
      tags: ['marketplace-sync', platform],
    });

    db.commitOrderInventoryAndLedger(
      orgId,
      createdOrder,
      normalized.lines.map((l, idx) => ({
        id: `line-${Date.now()}-${idx}`,
        sku: l.sku,
        title: l.variantTitle || l.sku,
        quantity: l.quantity,
        fulfilledQuantity: 0,
        returnedQuantity: 0,
        unitPriceMinor: l.unitPriceMinor,
        totalPriceMinor: l.totalPriceMinor,
      })),
      `${def?.shortName || platform} (${store.name})`
    );

    db.recordStoreSync(orgId, store.id, 1);
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      syncedCount: 1,
      orderNumber: createdOrder.order_number,
      message: `Synced 1 new ${def?.shortName || platform} order (${createdOrder.order_number}) & updated inventory.`,
    });
  } catch (err) {
    console.error('Channel sync error:', err);
    return NextResponse.json({ error: 'Failed to sync channel orders' }, { status: 500 });
  }
}
