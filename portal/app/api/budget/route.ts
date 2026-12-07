import { rangeFrom } from '@/lib/budget/routes';
import { allCompaniesView, budgetView } from '@/lib/budget/server';
import { budgetFailure, requireBudgetOwner } from '@/lib/budget/store';
import { getSessionUser } from '@/lib/permissions/server';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * Admin > Budget. `?companyId=&period=month|quarter|year&at=YYYY-MM-DD`
 * for one company, or `?all=1&period=&at=` for every company the person
 * owns side by side. Owners only.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const range = rangeFrom({
    period: params.get('period'),
    at: params.get('at'),
  });
  try {
    if (params.get('all') === '1') {
      const user = await getSessionUser();
      if (!user) return fail(401, 'Authentication required.');
      return ok(await allCompaniesView(user.id, range));
    }
    const guard = await requireBudgetOwner(params.get('companyId'));
    if (guard.response) return guard.response;
    return ok(await budgetView(guard.company, range));
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}
