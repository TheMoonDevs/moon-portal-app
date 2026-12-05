import { getReport, listReports } from '@/lib/budget/reports';
import { budgetFailure, requireBudgetOwner } from '@/lib/budget/store';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * Budget > Reports: `?companyId=` lists the reports made when months were
 * closed; with `&id=` one report with its numbers. Owners only.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const guard = await requireBudgetOwner(params.get('companyId'));
    if (guard.response) return guard.response;
    const id = params.get('id');
    if (id) return ok(await getReport(guard.company.id, id));
    return ok({ reports: await listReports(guard.company.id) });
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}
