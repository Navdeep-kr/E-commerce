import { NextResponse } from 'next/server';
import { FinanceService, type LedgerTransaction } from '@storefront-ops/core';
import { db } from '@storefront-ops/db';
import { requireApiSession } from '@/lib/auth/session-server';

export async function GET() {
  const auth = await requireApiSession('finance', 'view');
  if ('errorResponse' in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const transactions: LedgerTransaction[] = db.getLedgerTransactions(orgId).map((t) => ({
    id: t.id,
    entryNumber: t.entryNumber,
    occurredAtIso: t.occurredAtIso,
    description: t.description,
    category: t.category,
    lines: t.lines,
  }));

  const isBalanced = transactions.every(
    (t) =>
      t.lines.reduce((sum, l) => sum + l.debitMinor, 0) ===
      t.lines.reduce((sum, l) => sum + l.creditMinor, 0)
  );

  return NextResponse.json({
    transactions,
    isBalanced,
    entriesCount: transactions.length,
  });
}
