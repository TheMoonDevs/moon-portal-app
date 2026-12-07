import { isDay, todayIst } from '@/lib/payments/schedule';
import type { SessionUser } from '@/lib/permissions/server';
import { fail, ok } from '@/lib/workspace/server';

import { BUDGET_PERIODS, type BudgetPeriod, periodRange } from './periods';
import { budgetView } from './server';
import { budgetFailure, requireBudgetOwner } from './store';

/** The period asked for: `period` (month, quarter, year) and a day in it. */
export function rangeFrom(raw: { period?: unknown; at?: unknown } | null) {
  const period = BUDGET_PERIODS.includes(raw?.period as BudgetPeriod)
    ? (raw?.period as BudgetPeriod)
    : 'month';
  return periodRange(period, isDay(raw?.at) ? raw.at : todayIst());
}

/**
 * Runs one owner-only change, then answers with the Budget tab as it now
 * stands for the period the screen shows (`view: { period, at }`).
 */
export async function ownerChange(
  body: Record<string, any>,
  run: (user: SessionUser, companyId: string) => Promise<unknown>,
) {
  const companyId = typeof body?.companyId === 'string' ? body.companyId : '';
  try {
    const guard = await requireBudgetOwner(companyId);
    if (guard.response) return guard.response;
    await run(guard.user, companyId);
    return ok(await budgetView(guard.company, rangeFrom(body?.view ?? null)));
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}
