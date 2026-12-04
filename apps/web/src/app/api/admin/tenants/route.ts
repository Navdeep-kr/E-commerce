import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  SuperadminService,
  SUBSCRIPTION_PLANS,
  type TenantSummary,
  type SubscriptionPlanId,
} from '@storefront-ops/core';
import { db } from '@storefront-ops/db';
import { isPlatformAdminEmail } from '@/lib/auth/session';
import { requireApiSession } from '@/lib/auth/session-server';

const superadminService = new SuperadminService();

const updateTenantSchema = z.object({
  organizationId: z.string().min(1),
  action: z.enum(['override_plan', 'toggle_freeze']),
  planId: z.enum(['starter', 'growth', 'scale']).optional(),
  isFrozen: z.boolean().optional(),
  reason: z.string().min(3),
});

function buildTenantSummaries(): TenantSummary[] {
  return db.getAllOrganizations().map((org) => {
    const sub = db.getSubscription(org.id);
    const usage = db.getUsageMetrics(org.id);
    const users = db.getUsersByOrganization(org.id);
    const owner = users.find((u) => u.role === 'owner_admin') || users[0];
    const plan = SUBSCRIPTION_PLANS[sub.planId];
    return {
      organizationId: org.id,
      name: org.name,
      slug: org.slug,
      ownerEmail: owner?.email || 'owner@unknown',
      planId: sub.planId,
      status: sub.isReadOnly
        ? 'frozen'
        : sub.status === 'unpaid'
        ? 'past_due'
        : sub.status,
      monthlyOrderVolume: usage.monthlyOrdersUsed,
      totalSeats: usage.teamSeatsUsed,
      createdAt: org.created_at,
      mrrCents: sub.status === 'active' ? plan.monthlyPriceCents : 0,
      isFrozen: sub.isReadOnly,
    };
  });
}

async function requireSuperAdmin() {
  const auth = await requireApiSession();
  if ('errorResponse' in auth) return auth;
  if (!isPlatformAdminEmail(auth.session.email)) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Forbidden: Platform superadmin privileges required.' },
        { status: 403 }
      ),
    };
  }
  return auth;
}

export async function GET(_req: NextRequest) {
  const auth = await requireSuperAdmin();
  if ('errorResponse' in auth) return auth.errorResponse;

  const tenants = buildTenantSummaries();
  const metrics = superadminService.calculatePlatformMetrics(tenants);
  return NextResponse.json({ tenants, metrics });
}

export async function POST(req: NextRequest) {
  const auth = await requireSuperAdmin();
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const json = await req.json();
    const parsed = updateTenantSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid tenant action payload', details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { organizationId, action, planId, isFrozen, reason } = parsed.data;
    const org = db.getOrganizationById(organizationId);
    if (!org) {
      return NextResponse.json({ error: 'Tenant not found' }, { status: 404 });
    }

    let message = '';
    if (action === 'override_plan' && planId) {
      db.updateSubscription(organizationId, {
        planId: planId as SubscriptionPlanId,
        status: 'active',
        isReadOnly: false,
      });
      message = `Overrode tenant ${org.name} to ${SUBSCRIPTION_PLANS[planId].name} plan. Reason: ${reason}`;
    } else if (action === 'toggle_freeze' && isFrozen !== undefined) {
      db.updateSubscription(organizationId, { isReadOnly: isFrozen });
      message = `Tenant ${org.name} is now ${isFrozen ? 'FROZEN (read-only)' : 'UNFROZEN (active)'}. Reason: ${reason}`;
    } else {
      return NextResponse.json({ error: 'Missing required action parameters' }, { status: 400 });
    }
    await db.flushAsync();

    const tenants = buildTenantSummaries();
    const metrics = superadminService.calculatePlatformMetrics(tenants);
    const updatedTenant = tenants.find((t) => t.organizationId === organizationId);

    return NextResponse.json({
      success: true,
      message,
      tenant: updatedTenant,
      tenants,
      metrics,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to execute superadmin operation' },
      { status: 500 }
    );
  }
}
