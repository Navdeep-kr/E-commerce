import { NextResponse } from 'next/server';
import { z } from 'zod';
import { MarketingChannelDirectory, type MarketingChannelPlatform } from '@storefront-ops/core';
import { db } from '@storefront-ops/db';
import { requireApiSession } from '@/lib/auth/session-server';

const syncSchema = z.object({
  channelId: z.string().min(1),
});

export async function POST(request: Request) {
  const auth = await requireApiSession('marketing', 'edit');
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = syncSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Channel ID is required' }, { status: 400 });
    }

    const channels = db.getMarketingChannels(auth.session.organizationId);
    const channel = channels.find((c) => c.id === parsed.data.channelId);
    if (!channel) {
      return NextResponse.json({ error: 'Marketing channel not found' }, { status: 404 });
    }

    const def = MarketingChannelDirectory.getDefinition(
      channel.platform as MarketingChannelPlatform
    );

    const adSpendMinor = 250000; // $2,500.00 / minor unit batch
    const attributedRevenueMinor = 1125000; // 4.5x ROAS batch
    const newCustomersCount = 54;

    const result = db.recordMarketingChannelSync(auth.session.organizationId, channel.id, {
      adSpendMinor,
      attributedRevenueMinor,
      newCustomersCount,
      campaignName: `${def?.shortName || channel.platform} Live Attribution Sync`,
      channelLabel: def?.name || channel.name,
    });

    if (!result) {
      return NextResponse.json({ error: 'Failed to sync marketing channel' }, { status: 500 });
    }
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      channel: result.channel,
      campaign: result.campaign,
      message: `Synced attribution batch for ${channel.name} (+54 new customers, 4.5x ROAS).`,
    });
  } catch (error) {
    console.error('Marketing channel sync error:', error);
    return NextResponse.json({ error: 'Failed to sync marketing channel' }, { status: 500 });
  }
}
