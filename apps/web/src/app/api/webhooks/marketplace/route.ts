import { NextResponse } from 'next/server';
import { MarketplaceAdapter, WebhookPipeline, type ChannelPlatform } from '@storefront-ops/integrations';
import { db } from '@storefront-ops/db';

const pipeline = new WebhookPipeline();

export async function POST(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const platform = (searchParams.get('platform') || 'amazon') as ChannelPlatform;
    const rawBody = await request.text();
    const signature =
      request.headers.get('x-marketplace-signature') ||
      request.headers.get('x-fk-signature') ||
      request.headers.get('x-amz-sns-signature') ||
      '';
    const sellerId =
      request.headers.get('x-seller-id') ||
      searchParams.get('sellerId') ||
      '';
    const eventId =
      request.headers.get('x-webhook-id') || `${platform}_${Date.now()}`;

    if (process.env.NODE_ENV === 'production' || signature) {
      if (!signature) {
        return NextResponse.json({ error: 'Missing marketplace webhook signature header' }, { status: 401 });
      }
      const secret = process.env.MARKETPLACE_WEBHOOK_SECRET || 'mock_marketplace_secret';
      if (!MarketplaceAdapter.verifyHmac(rawBody, signature, secret)) {
        return NextResponse.json({ error: 'Invalid marketplace HMAC signature' }, { status: 401 });
      }
    }

    const payload = JSON.parse(rawBody);
    await db.hydrateFromPostgresAsync();
    const def = MarketplaceAdapter.getDefinition(platform);
    let createdOrder: any = null;

    const result = pipeline.ingestWebhook(
      {
        integrationId: `${platform}:${sellerId || 'default'}`,
        eventId,
        eventType: 'order.created',
        payload,
        receivedAtIso: new Date().toISOString(),
      },
      (p) => {
        const order = MarketplaceAdapter.normalizeOrder(platform, p);
        const targetOrg =
          db.getOrganizationByStoreDomain(sellerId || p.sellerId) ||
          (process.env.NODE_ENV !== 'production' ? db.getOrganizationBySlug('acme-commerce') : null);

        if (!targetOrg) {
          throw new Error(`No workspace matched for ${platform} seller "${sellerId || p.sellerId || 'unknown'}"`);
        }

        createdOrder = db.createOrder(targetOrg.id, {
          order_number: order.orderNumber,
          status: 'paid',
          currency: order.currency,
          subtotal_minor: order.totalAmountMinor,
          total_minor: order.totalAmountMinor,
          payment_status: 'paid',
          fulfillment_status: 'unfulfilled',
          risk_level: 'low',
          shipping_address: {
            ...order.shippingAddress,
            name: order.customerName,
            email: order.customerEmail,
            channel: def?.shortName || platform,
          } as any,
          billing_address: {
            name: order.customerName,
            email: order.customerEmail,
          } as any,
          placed_at: order.placedAt,
          tags: ['marketplace-webhook', platform],
        });

        db.commitOrderInventoryAndLedger(
          targetOrg.id,
          createdOrder,
          order.lines.map((l, idx) => ({
            id: `line-${Date.now()}-${idx}`,
            sku: l.sku,
            title: l.variantTitle || l.sku,
            quantity: l.quantity,
            fulfilledQuantity: 0,
            returnedQuantity: 0,
            unitPriceMinor: l.unitPriceMinor,
            totalPriceMinor: l.totalPriceMinor,
          })),
          def?.shortName || platform
        );

        return { order, createdOrder };
      }
    );

    await db.flushAsync();

    return NextResponse.json({
      success: true,
      platform,
      ingestionStatus: result.status,
      message: result.message,
      persistedOrderId: createdOrder?.id,
    });
  } catch (error: any) {
    console.error('Marketplace webhook error:', error);
    return NextResponse.json({ error: error.message || 'Webhook processing failed' }, { status: 500 });
  }
}
