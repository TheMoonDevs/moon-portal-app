import { budgetBillUpload } from '@/lib/budget/edit';
import { budgetFailure, requireBudgetOwner } from '@/lib/budget/store';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * A signed link to upload a bill for an expense:
 * `{ companyId, fileName, fileType, size }` → `{ key, url, headers }`.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  try {
    const guard = await requireBudgetOwner(body?.companyId);
    if (guard.response) return guard.response;
    return ok(await budgetBillUpload(guard.company.id, body));
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}
