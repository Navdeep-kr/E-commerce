import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@storefront-ops/db';
import { authenticatePublicApiKey } from '@/lib/auth/api-key-auth';

const createApiOrderSchema = z.object({
  orderNumber: z.string().optional(),
  customerEmail: z.string().email().optional(),
  customerName: z.string().optional(),
  currency: z.string().default('USD'),
  totalAmountMinor: z.number().int().nonnegative(),
  shippingAddress: z.record(z.string(), z.unknown()).optional(),
});

export async function GET(request: Request) {
  await db.hydrateFromPostgresAsync();
  const auth = authenticatePublicApiKey(request, 'orders:read');
  if (!auth.authenticated) {
    return auth.response;
  }

  const { searchParams } = new URL(request.url);
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
  const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get('pageSize') || '50', 10)));

  const orgOrders = db.getOrders(auth.organizationId, 500);
  const start = (page - 1) * pageSize;
  const paged = orgOrders.slice(start, start + pageSize).map((o) => {
    const sAddr = (o.shipping_address || {}) as Record<string, string>;
    const bAddr = (o.billing_address || {}) as Record<string, string>;
    return {
      id: o.id,
      orderNumber: o.order_number,
      status: o.status,
      paymentStatus: o.payment_status,
      fulfillmentStatus: o.fulfillment_status,
      customerName: sAddr.name || bAddr.name || 'Customer',
      customerEmail: bAddr.email || sAddr.email || null,
      totalAmountMinor: o.total_minor,
      currency: o.currency,
      placedAt: o.placed_at,
    };
  });

  return NextResponse.json(
    {
      success: true,
      data: paged,
      pagination: { totalCount: orgOrders.length, page, pageSize },
    },
    {
      headers: {
        'X-RateLimit-Limit': String(auth.rateLimit.limit),
        'X-RateLimit-Remaining': String(auth.rateLimit.remaining),
        'X-RateLimit-Reset': String(auth.rateLimit.resetUnixSeconds),
      },
    }
  );
}

export async function POST(request: Request) {
  await db.hydrateFromPostgresAsync();
  const auth = authenticatePublicApiKey(request, 'orders:write');
  if (!auth.authenticated) {
    return auth.response;
  }

  try {
    const body = await request.json();
    const parsed = createApiOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid order payload', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const order = db.createOrder(auth.organizationId, {
      order_number: data.orderNumber,
      currency: data.currency,
      subtotal_minor: data.totalAmountMinor,
      total_minor: data.totalAmountMinor,
      status: 'paid',
      payment_status: 'paid',
      fulfillment_status: 'unfulfilled',
      shipping_address: {
        ...(data.shippingAddress || {}),
        ...(data.customerName ? { name: data.customerName } : {}),
        ...(data.customerEmail ? { email: data.customerEmail } : {}),
      },
      billing_address: {
        ...(data.customerName ? { name: data.customerName } : {}),
        ...(data.customerEmail ? { email: data.customerEmail } : {}),
      },
      tags: ['api-v1'],
    });
    await db.flushAsync();

    return NextResponse.json(
      {
        success: true,
        orderId: order.id,
        orderNumber: order.order_number,
        status: order.status,
        message: 'Order created via public REST API v1.',
      },
      {
        status: 201,
        headers: {
          'X-RateLimit-Limit': String(auth.rateLimit.limit),
          'X-RateLimit-Remaining': String(auth.rateLimit.remaining),
          'X-RateLimit-Reset': String(auth.rateLimit.resetUnixSeconds),
        },
      }
    );
  } catch (err) {
    console.error('Public API v1 order creation error:', err);
    return NextResponse.json({ error: 'Failed to create order' }, { status: 500 });
  }
}
