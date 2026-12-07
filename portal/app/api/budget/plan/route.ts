import { changePlan, fyFrom, planPage } from '@/lib/budget/plan';
import { budgetFailure, requireBudgetOwner } from '@/lib/budget/store';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * Budget > Plan: `?companyId=&fy=YYYY-04-01` (this year when left out).
 * Owners only.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const guard = await requireBudgetOwner(params.get('companyId'));
    if (guard.response) return guard.response;
    return ok(await planPage(guard.company, fyFrom(params.get('fy'))));
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}

/**
 * One change to a year's plan, answered with the plan page:
 * `{ companyId, fy, action, … }` where action is
 *   line         { categoryId, months: number[12], reason? }
 *   start        { source: 'spent' | 'plan', all?: %, changes?: { [categoryId]: % },
 *                  peopleMonths?: number[12] }
 *   approve
 *   hire         { hire: { id?, title, monthlyPay, startMonth, openingId? } }
 *   remove-hire  { id }
 *   fill-hire    { id, filled: boolean, userId? }
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  try {
    const guard = await requireBudgetOwner(body?.companyId);
    if (guard.response) return guard.response;
    await changePlan(guard.user, guard.company.id, body);
    return ok(await planPage(guard.company, fyFrom(body?.fy)));
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}
