import {
  budgetFailure,
  historyList,
  requireBudgetOwner,
} from '@/lib/budget/store';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * Every change to a company's budget, newest first: `?companyId=`, with
 * `&area=` (plan, expense, subscription, category, cash, month) and
 * `&before=` (an ISO time) to page back. Owners only.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const guard = await requireBudgetOwner(params.get('companyId'));
    if (guard.response) return guard.response;
    return ok(
      await historyList(guard.company.id, {
        area: params.get('area'),
        before: params.get('before'),
      }),
    );
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}
