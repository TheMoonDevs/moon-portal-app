import { budgetCheck, type CheckTarget } from '@/lib/budget/checks';
import { budgetFailure, requireBudgetOwner } from '@/lib/budget/store';
import { mondayOnOrAfter, todayIst } from '@/lib/payments/schedule';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * What is left of a category's plan before money goes out, for owners:
 * `?companyId=&amount=` with `&categoryId=&on=YYYY-MM-DD` (an expense;
 * `&except=` the expense being edited) or `&kind=claim|oneoff` (paid on the
 * next Monday). Answers null when the year has no plan for it.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const guard = await requireBudgetOwner(params.get('companyId'));
    if (guard.response) return guard.response;
    const amount = Number(params.get('amount'));
    if (!Number.isFinite(amount) || amount < 0)
      return fail(400, 'Enter the amount.');
    const kind = params.get('kind');
    const on = params.get('on');
    let target: CheckTarget;
    let day: string;
    if (kind === 'claim' || kind === 'oneoff') {
      target = { system: kind === 'claim' ? 'claims' : 'people' };
      day = mondayOnOrAfter(todayIst());
    } else {
      const categoryId = params.get('categoryId');
      if (!categoryId || !on || !/^\d{4}-\d{2}-\d{2}$/.test(on))
        return fail(400, 'Which category and day?');
      target = { categoryId };
      day = on;
    }
    return ok(
      await budgetCheck(
        guard.company.id,
        target,
        amount,
        day,
        params.get('except'),
      ),
    );
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}
