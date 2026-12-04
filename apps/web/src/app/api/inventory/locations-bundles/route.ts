import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@storefront-ops/db';
import { requireApiSession } from '@/lib/auth/session-server';

export async function GET() {
  const auth = await requireApiSession('inventory', 'view');
  if ('errorResponse' in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  return NextResponse.json({
    locations: db.getLocations(orgId),
    bundles: db.getBundles(orgId),
    movements: db.getInventoryMovements(orgId).slice(0, 50),
  });
}

const createLocationSchema = z.object({
  action: z.literal('create_location'),
  name: z.string().min(2),
  code: z.string().min(2),
  city: z.string().min(1),
  state: z.string().default(''),
  country: z.string().min(2).default('US'),
});

const createBundleSchema = z.object({
  action: z.literal('create_bundle'),
  bundleSku: z.string().min(2),
  title: z.string().min(2),
  priceMinor: z.number().int().nonnegative(),
  components: z
    .array(
      z.object({
        sku: z.string().min(1),
        qtyPerBundle: z.number().int().positive(),
      })
    )
    .min(1),
});

export async function POST(request: Request) {
  const auth = await requireApiSession('inventory', 'create');
  if ('errorResponse' in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  try {
    const body = await request.json();

    if (body.action === 'create_location') {
      const parsed = createLocationSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid location payload' }, { status: 400 });
      }
      const location = db.createLocation(orgId, parsed.data);
      await db.flushAsync();
      return NextResponse.json({ success: true, location }, { status: 201 });
    }

    if (body.action === 'create_bundle') {
      const parsed = createBundleSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid bundle payload' }, { status: 400 });
      }
      const bundle = db.createBundle(orgId, parsed.data);
      await db.flushAsync();
      return NextResponse.json({ success: true, bundle }, { status: 201 });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    console.error('Locations/Bundles POST error:', err);
    return NextResponse.json({ error: 'Failed to process request' }, { status: 500 });
  }
}
