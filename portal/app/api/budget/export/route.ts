import { budgetExport } from '@/lib/budget/export';
import { rangeFrom } from '@/lib/budget/routes';
import { budgetFailure, requireBudgetOwner } from '@/lib/budget/store';
import { originOf } from '@/lib/mcp/tokens';
import { fail } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * A zip of a period's budget for the accountant: `?companyId=&period=&at=`.
 * The spending line by line, a summary against the plan, and the bills.
 * Owners only.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const guard = await requireBudgetOwner(params.get('companyId'));
    if (guard.response) return guard.response;
    const range = rangeFrom({
      period: params.get('period'),
      at: params.get('at'),
    });
    const zip = await budgetExport(guard.company, range, originOf(request));
    return new Response(Buffer.from(zip.bytes), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${zip.name}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}
