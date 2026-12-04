import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  MARKETING_CHANNEL_CATALOG,
  MarketingChannelDirectory,
  type MarketingChannelPlatform,
} from '@storefront-ops/core';
import { db } from '@storefront-ops/db';
import { requireApiSession } from '@/lib/auth/session-server';

const VALID_PLATFORMS = MARKETING_CHANNEL_CATALOG.map((c) => c.id) as [
  MarketingChannelPlatform,
  ...MarketingChannelPlatform[],
];

export async function GET() {
  const auth = await requireApiSession('marketing', 'view');
  if ('errorResponse' in auth) return auth.errorResponse;

  const stored = db.getMarketingChannels(auth.session.organizationId);
  const channels = stored.map((ch) => {
    const def = MarketingChannelDirectory.getDefinition(ch.platform as MarketingChannelPlatform);
    return {
      id: ch.id,
      platform: ch.platform,
      shortName: def?.shortName || ch.platform,
      platformName: def?.name || ch.platform,
      category: def?.category || 'paid_social_search',
      region: def?.region || 'Global',
      name: ch.name,
      accountId: ch.account_id,
      trackingMode: ch.tracking_mode || def?.trackingModes?.[0] || 'Standard',
      utmSource: ch.utm_source,
      utmMedium: ch.utm_medium,
      status: ch.status,
      adSpendSyncedMinor: ch.ad_spend_synced_minor,
      attributedRevenueMinor: ch.attributed_revenue_minor,
      campaignsCount: ch.campaigns_count,
      lastSyncAt: ch.last_sync_at,
    };
  });

  return NextResponse.json({
    channels,
    catalog: MARKETING_CHANNEL_CATALOG,
  });
}

const connectChannelSchema = z.object({
  platform: z.enum(VALID_PLATFORMS),
  name: z.string().min(2),
  accountId: z.string().min(2),
  trackingMode: z.string().optional(),
  apiToken: z.string().optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiSession('marketing', 'create');
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = connectChannelSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid marketing channel payload', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const def = MarketingChannelDirectory.getDefinition(parsed.data.platform);
    const created = db.connectMarketingChannel(auth.session.organizationId, {
      platform: parsed.data.platform,
      name: parsed.data.name.trim(),
      accountId: parsed.data.accountId.trim(),
      trackingMode: parsed.data.trackingMode || def?.trackingModes?.[0],
      apiToken: parsed.data.apiToken?.trim() || undefined,
      utmSource: def?.defaultUtmSource || parsed.data.platform,
      utmMedium: def?.defaultUtmMedium || 'paid',
    });
    await db.flushAsync();

    return NextResponse.json(
      {
        success: true,
        channel: created,
        message: `Connected ${def?.shortName || parsed.data.platform} account "${created.name}".`,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Marketing channel connect error:', error);
    return NextResponse.json({ error: 'Failed to connect marketing channel' }, { status: 500 });
  }
}

const disconnectSchema = z.object({
  channelId: z.string().min(1),
});

export async function DELETE(request: Request) {
  const auth = await requireApiSession('marketing', 'delete');
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = disconnectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Channel ID is required' }, { status: 400 });
    }

    const removed = db.disconnectMarketingChannel(
      auth.session.organizationId,
      parsed.data.channelId
    );
    if (!removed) {
      return NextResponse.json({ error: 'Marketing channel not found' }, { status: 404 });
    }
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      message: 'Marketing channel disconnected.',
    });
  } catch (error) {
    console.error('Marketing channel disconnect error:', error);
    return NextResponse.json({ error: 'Failed to disconnect marketing channel' }, { status: 500 });
  }
}
