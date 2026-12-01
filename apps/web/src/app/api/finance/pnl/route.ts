import { NextResponse } from 'next/server';
import { FinanceService, type LedgerTransaction } from '@storefront-ops/core';
import { db } from '@storefront-ops/db';
import { requireApiSession } from '@/lib/auth/session-server';

export async function GET() {
  const auth = await requireApiSession('finance', 'view');
  if ('errorResponse' in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const org = db.getOrganizationById(orgId);
  const currency = org?.reporting_currency || 'USD';
  const transactions: LedgerTransaction[] = db.getLedgerTransactions(orgId).map((t) => ({
    id: t.id,
    entryNumber: t.entryNumber,
    occurredAtIso: t.occurredAtIso,
    description: t.description,
    category: t.category,
    lines: t.lines,
  }));

  const currentMonth = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const pnl = FinanceService.compilePnL(transactions, currentMonth, currency);

  return NextResponse.json({
    pnl,
    transactions,
  });
}
