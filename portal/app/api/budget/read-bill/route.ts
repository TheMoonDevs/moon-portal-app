import { readBillWithClaude } from '@/lib/budget/readBill';
import { budgetFailure, requireBudgetOwner } from '@/lib/budget/store';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Claude reads an uploaded bill and suggests the expense's fields:
 * `{ companyId, key, type }` → a BillReading, or null when it can't.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  try {
    const guard = await requireBudgetOwner(body?.companyId);
    if (guard.response) return guard.response;
    return ok(await readBillWithClaude(guard.company.id, body));
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}
