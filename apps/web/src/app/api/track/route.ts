import { NextResponse } from 'next/server';
import { db } from '@storefront-ops/db';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const orgSlug = searchParams.get('orgSlug') || '';
  const orderNumber = searchParams.get('orderNumber') || '';
  const email = searchParams.get('email') || undefined;

  if (!orgSlug || !orderNumber) {
    return NextResponse.json(
      { error: 'Please provide both organization slug and order number.' },
      { status: 400 }
    );
  }

  if (db.isPostgresConfigured()) {
    await db.hydrateFromPostgresAsync();
  }

  const tracking = db.getPublicOrderTracking(orgSlug, orderNumber, email);
  if (!tracking) {
    return NextResponse.json(
      { error: 'No matching order found. Verify your order number and email address.' },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, tracking });
}
