import { cashView, removeBalance, saveBalance } from '@/lib/budget/cash';
import { budgetFailure, requireBudgetOwner } from '@/lib/budget/store';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/** Budget > Cash: bank balances, burn and runway. `?companyId=`. Owners only. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const guard = await requireBudgetOwner(params.get('companyId'));
    if (guard.response) return guard.response;
    return ok(await cashView(guard.company.id));
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}

/**
 * `{ companyId, month: YYYY-MM-01, amount, note? }` types in the balance on
 * the 1st of a month; `{ companyId, month, remove: true }` takes it out.
 * Answered with the Cash view.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  try {
    const guard = await requireBudgetOwner(body?.companyId);
    if (guard.response) return guard.response;
    if (body?.remove) await removeBalance(guard.user, guard.company.id, body);
    else await saveBalance(guard.user, guard.company.id, body);
    return ok(await cashView(guard.company.id));
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}
