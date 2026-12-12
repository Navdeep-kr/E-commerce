import { NextResponse } from "next/server";
import { FinanceService, type PayoutReconciliationInput } from "@storefront-ops/core";
import { db } from "@storefront-ops/db";
import { requireApiSession } from "@/lib/auth/session-server";

export async function GET() {
  const auth = await requireApiSession("finance", "view");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const orders = db.getOrders(orgId, 500);
  const transactions = db.getLedgerTransactions(orgId);

  const grossSalesMinor = orders.reduce((s, o) => s + o.total_minor, 0);
  let refundsMinor = 0;
  let processorFeesMinor = 0;
  for (const o of orders) {
    const det = db.getOrderWithDetails(orgId, o.id);
    if (det) {
      refundsMinor += det.meta.refunded_minor || 0;
      processorFeesMinor += det.meta.payment_fee_minor || 0;
    }
  }

  for (const tx of transactions) {
    if (tx.category === "refund") {
      const txTotal = tx.lines.reduce((s, l) => s + l.debitMinor, 0);
      if (txTotal > refundsMinor) refundsMinor = txTotal;
    }
  }

  const netDepositMinor = Math.max(0, grossSalesMinor - refundsMinor - processorFeesMinor);
  const payouts: PayoutReconciliationInput[] =
    orders.length === 0
      ? []
      : [
          {
            payoutId: `po_live_${auth.session.organizationSlug.slice(0, 10)}`,
            bankDepositMinor: netDepositMinor,
            grossSalesMinor,
            refundsMinor,
            processorFeesMinor,
            adjustmentsMinor: 0,
          },
        ];

  const reconciledList = payouts.map((p) => {
    const res = FinanceService.reconcilePayout(p);
    return {
      ...p,
      reconciliation: res,
    };
  });

  return NextResponse.json({ payouts: reconciledList });
}
