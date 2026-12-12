import { NextResponse } from "next/server";
import { z } from "zod";
import { MarketingService } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET() {
  const auth = await requireApiSession("marketing", "view");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const campaignsRaw = db.getCampaigns(orgId);
  const orgOrders = db.getOrders(orgId, 500);
  const totalStoreGrossSalesMinor =
    orgOrders.reduce((s, o) => s + o.total_minor, 0) ||
    campaignsRaw.reduce((s, c) => s + c.attributedRevenueMinor, 0);
  const totalAdSpendMinor = campaignsRaw.reduce((acc, c) => acc + c.adSpendMinor, 0);
  const totalAttributedRevenueMinor = campaignsRaw.reduce(
    (s, c) => s + c.attributedRevenueMinor,
    0
  );
  const totalNewCustomers = campaignsRaw.reduce((s, c) => s + c.newCustomersCount, 0);
  const blendedMer =
    totalAdSpendMinor > 0
      ? Math.round((totalStoreGrossSalesMinor / totalAdSpendMinor) * 100) / 100
      : 0;
  const blendedRoas =
    totalAdSpendMinor > 0
      ? Math.round((totalAttributedRevenueMinor / totalAdSpendMinor) * 100) / 100
      : 0;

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
      totalAttributedRevenueMinor,
      totalStoreGrossSalesMinor,
      totalNewCustomers,
      blendedMer,
      blendedRoas,
      avgRoas:
        enrichedCampaigns.length > 0
          ? Math.round(
              (enrichedCampaigns.reduce((s, c) => s + c.roas, 0) / enrichedCampaigns.length) * 100
            ) / 100
          : 0,
    },
  });
}

const createCampaignSchema = z.object({
  name: z.string().min(2),
  channel: z.string().min(2),
  channelPlatform: z.string().optional(),
  status: z.enum(["active", "paused", "completed"]).optional(),
  adSpendMinor: z.number().int().nonnegative(),
  attributedRevenueMinor: z.number().int().nonnegative(),
  newCustomersCount: z.number().int().nonnegative(),
});

export async function POST(request: Request) {
  const auth = await requireApiSession("marketing", "create");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = createCampaignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid campaign payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const today = new Date().toISOString().split("T")[0];
    const created = db.createCampaign(auth.session.organizationId, {
      name: parsed.data.name.trim(),
      channel: parsed.data.channel.trim(),
      channelPlatform: parsed.data.channelPlatform,
      status: parsed.data.status || "active",
      startDate: today,
      endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
      adSpendMinor: parsed.data.adSpendMinor,
      attributedRevenueMinor: parsed.data.attributedRevenueMinor,
      newCustomersCount: parsed.data.newCustomersCount,
    });
    await db.flushAsync();

    return NextResponse.json(
      {
        success: true,
        campaign: created,
        message: `Campaign "${created.name}" created on ${created.channel}.`,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Campaign create error:", error);
    return NextResponse.json({ error: "Failed to create campaign" }, { status: 500 });
  }
}
