import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@storefront-ops/db';
import { requireApiSession } from '@/lib/auth/session-server';

const disconnectSchema = z.object({
  storeId: z.string().min(1, 'Store ID is required'),
});

export async function POST(request: Request) {
  const auth = await requireApiSession('integrations', 'delete');
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = disconnectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    const { storeId } = parsed.data;
    const removed = db.deleteStore(storeId, auth.session.organizationId);

    if (!removed) {
      return NextResponse.json({ error: 'Store not found or unauthorized' }, { status: 404 });
    }
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      message: 'Integration successfully disconnected and removed from active synchronization.',
    });
  } catch (error) {
    console.error('Integrations disconnect error:', error);
    return NextResponse.json({ error: 'Failed to disconnect integration' }, { status: 500 });
  }
}
