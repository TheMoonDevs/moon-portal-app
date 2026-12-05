import { notify } from '@/lib/payments/followUps';
import { addDays, longDay, todayIst } from '@/lib/payments/schedule';
import { companyOwners } from '@/lib/payments/store';
import { formatAmount } from '@/lib/payments/types';

import { runCashReminders } from './cash';
import { runPlanAlerts } from './checks';
import { runCloseTasks } from './months';
import { budgetCollections } from './store';

export const ADMIN_BUDGET_URL = '/admin?tab=budget';

const REMIND_DAYS = 3;

/*
 * The budget's part of the daily job:
 *   - three days before a subscription renews, its company's owners are
 *     told what will be charged, once per renewal date;
 *   - early in the month, owners who keep the bank balance here are asked
 *     for this month's (lib/budget/cash);
 *   - on the 1st to 5th, the owner who gets the Monday payments task gets
 *     one to close the month just ended (lib/budget/months);
 *   - owners hear once when a category reaches 80% and 100% of its plan
 *     for the month or quarter (lib/budget/checks).
 */
export async function runBudgetDaily({ dryRun = false } = {}) {
  const renewals = await runRenewalReminders({ dryRun });
  const cash = await runCashReminders({ dryRun }).catch((e) => {
    console.error('[budget] balance reminders', e);
    return { cashReminders: 0 };
  });
  const close = await runCloseTasks({ dryRun }).catch((e) => {
    console.error('[budget] close tasks', e);
    return { closeTasks: 0 };
  });
  const alerts = await runPlanAlerts({ dryRun }).catch((e) => {
    console.error('[budget] plan alerts', e);
    return { planAlerts: 0 };
  });
  return { ...renewals, ...cash, ...close, ...alerts };
}

async function runRenewalReminders({ dryRun = false } = {}) {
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
