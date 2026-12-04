import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@storefront-ops/db';
import { authenticatePublicApiKey } from '@/lib/auth/api-key-auth';

const adjustSchema = z.object({
  sku: z.string().min(1),
  delta: z.number().int(),
  reason: z.string().default('correction'),
});

export async function GET(request: Request) {
  await db.hydrateFromPostgresAsync();
  const auth = authenticatePublicApiKey(request, 'inventory:read');
  if (!auth.authenticated) {
    return auth.response;
  }

  const inventoryStock = db.getInventory(auth.organizationId).map((item) => ({
    sku: item.sku,
    title: item.title,
    onHand: item.on_hand,
    committed: item.committed,
    available: item.available,
    incoming: item.incoming,
    location: item.location_name,
    binLocation: item.bin_location,
  }));

  return NextResponse.json(
    {
      success: true,
      data: inventoryStock,
      totalItems: inventoryStock.length,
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
  const auth = authenticatePublicApiKey(request, 'inventory:write');
  if (!auth.authenticated) {
    return auth.response;
  }

  try {
    const body = await request.json();
    const parsed = adjustSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid inventory adjustment payload', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const updated = db.adjustInventory(
      auth.organizationId,
      parsed.data.sku,
      parsed.data.delta,
      parsed.data.reason
    );

    if (!updated) {
      return NextResponse.json({ error: `SKU "${parsed.data.sku}" not found.` }, { status: 404 });
    }
    await db.flushAsync();

    return NextResponse.json(
      {
        success: true,
        sku: updated.sku,
        delta: parsed.data.delta,
        reason: parsed.data.reason,
        available: updated.available,
        onHand: updated.on_hand,
        message: `Inventory for SKU ${updated.sku} adjusted successfully via public API v1.`,
      },
      {
        headers: {
          'X-RateLimit-Limit': String(auth.rateLimit.limit),
          'X-RateLimit-Remaining': String(auth.rateLimit.remaining),
          'X-RateLimit-Reset': String(auth.rateLimit.resetUnixSeconds),
        },
      }
    );
  } catch (err) {
    console.error('Public API v1 inventory error:', err);
    return NextResponse.json({ error: 'Failed to adjust inventory' }, { status: 500 });
  }
}
