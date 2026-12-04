import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@storefront-ops/db';
import { requireApiSession } from '@/lib/auth/session-server';

const createKeySchema = z.object({
  name: z.string().min(2).max(80),
  environment: z.enum(['live', 'test']).default('live'),
  scopes: z.array(z.string()).min(1),
});

export async function GET() {
  const auth = await requireApiSession('settings', 'view');
  if ('errorResponse' in auth) return auth.errorResponse;

  const keys = db.getApiKeys(auth.session.organizationId).map((k) => ({
    id: k.id,
    name: k.name,
    keyPrefix: k.key_prefix,
    preview: k.preview,
    scopes: k.scopes,
    rateLimitPerMin: k.rate_limit_per_min,
    createdAtIso: k.created_at,
    lastUsedAtIso: k.last_used_at,
  }));

  return NextResponse.json({ keys });
}

export async function POST(request: Request) {
  const auth = await requireApiSession('settings', 'create');
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = createKeySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid API key payload', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const { rawKey, record } = db.createApiKey(auth.session.organizationId, {
      name: parsed.data.name,
      environment: parsed.data.environment,
      scopes: parsed.data.scopes,
    });
    await db.flushAsync();

    return NextResponse.json(
      {
        success: true,
        rawKey,
        apiKeyRecord: {
          id: record.id,
          name: record.name,
          keyPrefix: record.key_prefix,
          preview: record.preview,
          scopes: record.scopes,
          rateLimitPerMin: record.rate_limit_per_min,
          createdAtIso: record.created_at,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('Create API key error:', err);
    return NextResponse.json({ error: 'Failed to create API key' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireApiSession('settings', 'delete');
  if ('errorResponse' in auth) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const keyId = searchParams.get('id');
  if (!keyId) {
    return NextResponse.json({ error: 'Missing key id' }, { status: 400 });
  }

  const revoked = db.revokeApiKey(auth.session.organizationId, keyId);
  if (!revoked) {
    return NextResponse.json({ error: 'API key not found' }, { status: 404 });
  }
  await db.flushAsync();

  return NextResponse.json({ success: true });
}
