import { closeMonth, monthClose, reopenMonth } from '@/lib/budget/months';
import { budgetFailure, requireBudgetOwner } from '@/lib/budget/store';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

const isMonth = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-01$/.test(v);

/**
 * Closing a month: `?companyId=&month=YYYY-MM-01` answers what is left to
 * check, what went over plan, and whether it is closed. Owners only.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const guard = await requireBudgetOwner(params.get('companyId'));
    if (guard.response) return guard.response;
    const month = params.get('month');
    if (!isMonth(month)) return fail(400, 'Which month?');
    return ok(await monthClose(guard.company.id, month));
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}

/**
 * `{ companyId, month, action: 'close', notes: { [categoryId]: text } }`
 * locks a month; `{ companyId, month, action: 'reopen', reason }` opens it
 * again. Answered with the month as it now is.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  try {
    const guard = await requireBudgetOwner(body?.companyId);
    if (guard.response) return guard.response;
    if (!isMonth(body?.month)) return fail(400, 'Which month?');
    if (body.action === 'reopen')
      await reopenMonth(guard.user, guard.company.id, body);
    else if (body.action === 'close')
      await closeMonth(guard.user, guard.company.id, body);
    else return fail(400, 'Close or reopen?');
    return ok(await monthClose(guard.company.id, body.month));
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}
