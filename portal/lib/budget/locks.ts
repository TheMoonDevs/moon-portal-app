import { PaymentError } from '@/lib/payments/store';

import { longMonthName } from './periods';
import { budgetCollections } from './store';

/*
 * A closed month is locked: what was spent in it stops changing. Expenses
 * dated in it can't be added, changed or deleted, and payments can't be
 * marked paid, or back to not paid, on a day in it. An owner can reopen it.
 * Kept apart from the month close itself so Payments can check it without
 * pulling in the rest of the budget.
 */

export const monthOf = (day: string) => `${day.slice(0, 7)}-01`;

/** Whether the month `day` falls in is locked for the company. */
export async function isLocked(companyId: string, day: string) {
  const { months } = await budgetCollections();
  const doc = await months.findOne(
    { companyId, month: monthOf(day), locked: { $ne: null } },
    { projection: { _id: 1 } },
  );
  return !!doc;
}

/** Refuses a change to a locked month, saying which and what to do. */
export async function assertOpen(companyId: string, ...days: string[]) {
  for (const day of Array.from(new Set(days.filter(Boolean).map(monthOf))))
    if (await isLocked(companyId, day))
      throw new PaymentError(
        409,
        `${longMonthName(day)} is closed, so its numbers can’t change. An owner can reopen it in Budget.`,
      );
}
