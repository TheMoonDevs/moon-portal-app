import { notify } from '@/lib/payments/followUps';
import { addDays, longDay, todayIst } from '@/lib/payments/schedule';
import { companyOwners } from '@/lib/payments/store';
import { formatAmount } from '@/lib/payments/types';

import { budgetCollections } from './store';

export const ADMIN_BUDGET_URL = '/admin?tab=budget';

const REMIND_DAYS = 3;

/*
 * The budget's part of the daily job: three days before a subscription
 * renews, its company's owners are told what will be charged, once per
 * renewal date.
 */
export async function runBudgetDaily({ dryRun = false } = {}) {
  const { subscriptions } = await budgetCollections();
  const on = addDays(todayIst(), REMIND_DAYS);
  const due = await subscriptions
    .find({ active: true, nextOn: on, remindedFor: { $ne: on } })
    .toArray();
  if (dryRun) return { renewalsOn: on, reminders: due.length };
  for (const s of due) {
    try {
      const owners = await companyOwners(s.companyId);
      await notify(
        owners.map((o) => o.userId),
        {
          title: `${s.name} renews in ${REMIND_DAYS} days`,
          body: `${formatAmount(s.amount)} on ${longDay(on)}. Mark it renewed in Budget once it’s charged.`,
          url: ADMIN_BUDGET_URL,
          matchId: s._id.toString(),
          matchType: 'BudgetSubscription',
          tag: `renewal-${s._id.toString()}-${on}`,
        },
      );
      await subscriptions.updateOne(
        { _id: s._id },
        { $set: { remindedFor: on } },
      );
    } catch (e) {
      console.error('[budget] renewal reminder', s._id.toString(), e);
    }
  }
  return { renewalsOn: on, reminders: due.length };
}
