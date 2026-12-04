import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ReturnsService, type ReturnItemInput } from '@storefront-ops/core';
import { db } from '@storefront-ops/db';
import { getServerSession, requireApiSession } from '@/lib/auth/session-server';

const createReturnSchema = z.object({
  orgSlug: z.string().optional(),
  orderNumber: z.string().min(1),
  customerName: z.string().optional().default('Customer'),
  customerEmail: z.string().optional().default('customer@example.com'),
  deliveryDateIso: z.string().min(1),
  resolution: z.enum(['refund', 'exchange', 'store_credit']).optional().default('refund'),
  exchangeSku: z.string().optional(),
  items: z
    .array(
      z.object({
        orderItemId: z.string(),
        sku: z.string(),
        quantity: z.number().int().positive(),
        unitPriceMinor: z.number().int().nonnegative(),
        reason: z.enum(['wrong_size', 'damaged', 'not_as_described', 'changed_mind', 'defective']),
        isFinalSale: z.boolean().optional(),
      })
    )
    .min(1),
  deductShipping: z.boolean().default(false),
});

export async function GET() {
  const auth = await requireApiSession('returns', 'view');
  if ('errorResponse' in auth) return auth.errorResponse;

  const returns = db.getReturns(auth.session.organizationId);
  return NextResponse.json({ returns });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createReturnSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid return request payload', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const { orgSlug, orderNumber, customerName, customerEmail, deliveryDateIso, resolution, exchangeSku, items, deductShipping } =
      parsed.data;

    // Resolve tenant either from authenticated staff session or from customer-facing portal orgSlug
    const session = await getServerSession();
    const targetOrg = session?.organizationId
      ? db.getOrganizationById(session.organizationId)
      : orgSlug
      ? db.getOrganizationBySlug(orgSlug)
      : null;

    if (!targetOrg) {
      return NextResponse.json({ error: 'Workspace organization could not be resolved.' }, { status: 401 });
    }

    const eligibility = ReturnsService.validateReturnEligibility(deliveryDateIso);
    if (!eligibility.eligible) {
      return NextResponse.json({ error: eligibility.reason }, { status: 422 });
    }

    for (const it of items) {
      if (it.isFinalSale) {
        return NextResponse.json(
          { error: `Item ${it.sku} is marked Final Sale and cannot be returned.` },
          { status: 422 }
        );
      }
    }

    const refund = ReturnsService.calculateRefund(items as ReturnItemInput[], deductShipping);
    const bonusCreditMinor = resolution === 'store_credit' ? Math.round(refund.netRefundMinor * 0.1) : 0;
    const primaryItem = items[0];

    const record = db.createReturn(targetOrg.id, {
      orderNumber,
      customerName,
      customerEmail,
      sku: primaryItem.sku,
      quantity: primaryItem.quantity,
      reason: primaryItem.reason,
      resolution,
      exchangeSku,
      bonusCreditMinor,
      refundAmountMinor: refund.netRefundMinor,
    });

    // If customer chose Instant Exchange, reserve the replacement SKU right away
    if (resolution === 'exchange' && exchangeSku) {
      db.adjustInventory(targetOrg.id, exchangeSku, -primaryItem.quantity, 'exchange_reservation');
    }
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      returnRecord: record,
      rmaNumber: record.rmaNumber,
      orderNumber,
      status: record.status,
      resolution,
      bonusCreditMinor,
      prepaidReturnLabelUrl: `/api/returns?label=${encodeURIComponent(record.rmaNumber)}`,
      refundSummary: refund,
      instructions:
        resolution === 'exchange'
          ? `Instant exchange reserved for ${exchangeSku || primaryItem.sku}. Drop off your original item using ${record.rmaNumber}.`
          : resolution === 'store_credit'
          ? `Store credit with +10% bonus ($${((refund.netRefundMinor + bonusCreditMinor) / 100).toFixed(2)}) will unlock upon carrier drop-off.`
          : 'Affix the prepaid label to your original packaging and drop off at any USPS location.',
    });
  } catch (error) {
    console.error('Create return error:', error);
    return NextResponse.json({ error: 'Failed to create return request' }, { status: 500 });
  }
}
