import { NextResponse } from 'next/server';
import { FulfillmentService, type PickItem } from '@storefront-ops/core';
import { db } from '@storefront-ops/db';
import { requireApiSession } from '@/lib/auth/session-server';

export async function GET() {
  const auth = await requireApiSession('fulfillment', 'view');
  if ('errorResponse' in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const orders = db
    .getOrders(orgId, 100)
    .filter((o) => ['paid', 'ready_to_pack', 'unfulfilled'].includes(o.status));
  const inventory = db.getInventory(orgId);

  const rawItems: PickItem[] = [];
  for (const ord of orders.slice(0, 15)) {
    const details = db.getOrderWithDetails(orgId, ord.id);
    if (!details) continue;
    for (const line of details.meta.lines) {
      const invMatch = inventory.find((i) => i.sku === line.sku);
      rawItems.push({
        sku: line.sku,
        variantTitle: line.title,
        binLocation: invMatch?.bin_location || 'A-01-01',
        quantity: Math.max(1, line.quantity - line.fulfilledQuantity),
        orderNumber: ord.order_number,
      });
    }
  }

  // Sort items alphabetically by aisle/bin sequence to minimize warehouse walking
  const optimized = FulfillmentService.optimizePickPath(rawItems);

  return NextResponse.json({
    batchId: `BATCH-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
    zone: 'Sorted Aisle-by-Aisle Wave Path',
    totalItems: optimized.reduce((acc, it) => acc + it.quantity, 0),
    items: optimized,
  });
}
