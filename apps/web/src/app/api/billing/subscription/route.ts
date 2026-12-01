import { NextRequest, NextResponse } from 'next/server';
import { db } from '@storefront-ops/db';
import {
  BillingService,
  SUBSCRIPTION_PLANS,
  type TenantSubscription,
  type UsageMetrics,
} from '@storefront-ops/core';
import { requireApiSession } from '@/lib/auth/session-server';

const billingService = new BillingService();

export async function GET(_req: NextRequest) {
  const auth = await requireApiSession('settings', 'view');
  if ('errorResponse' in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const rawSub = db.getSubscription(orgId);
  const subscription: TenantSubscription = {
    organizationId: rawSub.organizationId,
    planId: rawSub.planId,
    status: rawSub.status,
    currentPeriodStart: rawSub.currentPeriodStart,
    currentPeriodEnd: rawSub.currentPeriodEnd,
    trialEnd: rawSub.trialEnd,
    cancelAtPeriodEnd: rawSub.cancelAtPeriodEnd,
    gracePeriodEnd: rawSub.gracePeriodEnd,
    stripeCustomerId: rawSub.stripeCustomerId,
    stripeSubscriptionId: rawSub.stripeSubscriptionId,
    isReadOnly: rawSub.isReadOnly,
  };

  const usage: UsageMetrics = db.getUsageMetrics(orgId);
  const plan = SUBSCRIPTION_PLANS[subscription.planId];

  const orderQuota = billingService.checkQuota(subscription, usage, 'orders', 0);
  const skuQuota = billingService.checkQuota(subscription, usage, 'skus', 0);
  const seatQuota = billingService.checkQuota(subscription, usage, 'seats', 0);

  return NextResponse.json({
    subscription,
    plan,
    usage,
    quotas: {
      orders: orderQuota,
      skus: skuQuota,
      seats: seatQuota,
    },
    availablePlans: Object.values(SUBSCRIPTION_PLANS),
  });
}
