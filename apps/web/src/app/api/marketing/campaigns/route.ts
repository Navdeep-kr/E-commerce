import { NextResponse } from 'next/server';
import { MarketingService } from '@storefront-ops/core';
import { db } from '@storefront-ops/db';
import { requireApiSession } from '@/lib/auth/session-server';

export async function GET() {
  const auth = await requireApiSession('marketing', 'view');
  if ('errorResponse' in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const campaignsRaw = db.getCampaigns(orgId);
  const orgOrders = db.getOrders(orgId, 500);
  const totalStoreGrossSalesMinor =
    orgOrders.reduce((s, o) => s + o.total_minor, 0) ||
    campaignsRaw.reduce((s, c) => s + c.attributedRevenueMinor, 0);
  const totalAdSpendMinor = campaignsRaw.reduce((acc, c) => acc + c.adSpendMinor, 0);
  const blendedMer =
    totalAdSpendMinor > 0 ? Math.round((totalStoreGrossSalesMinor / totalAdSpendMinor) * 100) / 100 : 0;

  const enrichedCampaigns = campaignsRaw.map((c) => {
    const metrics = MarketingService.calculateCampaignMetrics({
      adSpendMinor: c.adSpendMinor,
      attributedRevenueMinor: c.attributedRevenueMinor,
      totalGrossSalesMinor: totalStoreGrossSalesMinor || 1,
      newCustomersCount: c.newCustomersCount,
    });
    return {
      ...c,
      roas: metrics.roas,
      cacMinor: metrics.cacMinor,
    };
  });

  return NextResponse.json({
    campaigns: enrichedCampaigns,
    summary: {
      totalAdSpendMinor,
      totalAttributedRevenueMinor: campaignsRaw.reduce((s, c) => s + c.attributedRevenueMinor, 0),
      totalStoreGrossSalesMinor,
      blendedMer,
      avgRoas:
        enrichedCampaigns.length > 0
          ? Math.round((enrichedCampaigns.reduce((s, c) => s + c.roas, 0) / enrichedCampaigns.length) * 100) / 100
          : 0,
    },
  });
}
