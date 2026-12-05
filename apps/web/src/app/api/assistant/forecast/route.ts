import { NextRequest, NextResponse } from 'next/server';
import { ForecastingService, type SkuSalesHistory } from '@storefront-ops/core';
import { db } from '@storefront-ops/db';
import { requireApiSession } from '@/lib/auth/session-server';

const forecastingService = new ForecastingService();

export async function GET(_req: NextRequest) {
  const auth = await requireApiSession('inventory', 'view');
  if ('errorResponse' in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const inventory = db.getInventory(orgId);
  const products = db.getProducts(orgId);
  const orders = db.getOrders(orgId, 200);

  const soldQtyBySku = new Map<string, number>();
  for (const ord of orders) {
    const det = db.getOrderWithDetails(orgId, ord.id);
    for (const line of det?.meta?.lines || []) {
      const key = line.sku.toUpperCase();
      soldQtyBySku.set(key, (soldQtyBySku.get(key) || 0) + line.quantity);
    }
  }

  const skuHistories: SkuSalesHistory[] = inventory.slice(0, 25).map((inv) => {
    const prod = products.find((p) => p.sku.toUpperCase() === inv.sku.toUpperCase());
    const observedSold = soldQtyBySku.get(inv.sku.toUpperCase()) || 0;
    const unitsSold30d = Math.max(observedSold, inv.committed > 0 ? inv.committed * 4 : 6);
    const unitsSold7d = Math.max(Math.round(unitsSold30d / 4), observedSold);
    return {
      sku: inv.sku,
      name: inv.title,
      unitsSold7d,
      unitsSold30d,
      currentAvailableStock: inv.available,
      leadTimeDays: 14,
      safetyStockDays: 7,
      unitCostCents: prod?.cost_minor || 1500,
    };
  });

  const forecasts = forecastingService.generateCatalogForecast(skuHistories);
  return NextResponse.json({ forecasts, generatedAt: new Date().toISOString() });
}
