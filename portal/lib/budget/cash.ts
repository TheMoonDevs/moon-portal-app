import { notify } from '@/lib/payments/followUps';
import { isDay, todayIst } from '@/lib/payments/schedule';
import {
  asText,
  collections as paymentCollections,
  companyOwners,
  nowIso,
  PaymentError,
} from '@/lib/payments/store';
import { formatAmount } from '@/lib/payments/types';
import type { SessionUser } from '@/lib/permissions/server';

import { addMonths, longMonthName, monthEnd } from './periods';
import { type BalanceDoc, budgetCollections, recordHistory } from './store';
import type { BalanceView, CashView } from './types';

/*
 * Cash and runway (Budget > Cash). An owner types in what is in the bank
 * on the 1st of each month (Subhakar, 5 Dec 2026: typed in, no bank link).
 * Burn is the average spending of the last three full months; runway is
 * how many months the latest balance lasts at that burn, if no money came
 * in. Money coming in is not kept yet, so this is the careful answer.
 */

const BURN_MONTHS = 3;
const LIST_MONTHS = 24;
const MAX_BALANCE = 1_000_000_000_000;
/** Reminders go out on the first few days of the month, once. */
const REMIND_UNTIL_DAY = 3;

const thisMonthOf = (today: string) => `${today.slice(0, 7)}-01`;

const balanceView = (b: BalanceDoc): BalanceView => ({
  month: b.month,
  amount: b.amount,
  note: b.note,
  byName: b.byName,
  at: b.updatedAt,
});

/** What was spent in each month from `from` up to `until` (both month firsts). */
async function spentByMonth(companyId: string, from: string, until: string) {
  const { payments } = await paymentCollections();
  const { expenses } = await budgetCollections();
  const to = monthEnd(until);
  const [paid, spending] = await Promise.all([
    payments
      .find({
        companyId,
        status: 'PAID',
        currency: 'INR',
        'paid.on': { $gte: from, $lte: to },
      })
      .project<{ total: number; paid: { on: string } }>({
        total: 1,
        paid: 1,
      })
      .toArray(),
    expenses
      .find({ companyId, spentOn: { $gte: from, $lte: to } })
      .project<{ amount: number; spentOn: string }>({ amount: 1, spentOn: 1 })
      .toArray(),
  ]);
  const out = new Map<string, number>();
  for (let m = from; m <= until; m = addMonths(m, 1)) out.set(m, 0);
  const add = (day: string, n: number) => {
    const m = `${day.slice(0, 7)}-01`;
    if (out.has(m)) out.set(m, out.get(m)! + n);
  };
  for (const p of paid) add(p.paid.on, p.total);
  for (const e of spending) add(e.spentOn, e.amount);
  return Array.from(out.entries()).map(([month, spent]) => ({ month, spent }));
}

export async function cashView(companyId: string): Promise<CashView> {
  const today = todayIst();
  const thisMonth = thisMonthOf(today);
  const { balances } = await budgetCollections();
  const list = await balances
    .find({ companyId })
    .sort({ month: -1 })
    .limit(LIST_MONTHS)
    .toArray();

  // Spending for the months the balances cover, and at least the burn's.
  const oldest = list.length ? addMonths(list[list.length - 1].month, -1) : '';
  const burnFrom = addMonths(thisMonth, -BURN_MONTHS);
  const from = oldest && oldest < burnFrom ? oldest : burnFrom;
  const spending = await spentByMonth(
    companyId,
    from,
    addMonths(thisMonth, -1),
  );

  // Months before any spending was kept would pull the average down.
  const recent = spending.slice(-BURN_MONTHS);
  const firstKept = recent.findIndex((m) => m.spent > 0);
  const counted = firstKept === -1 ? [] : recent.slice(firstKept);
  const burn = counted.length
    ? {
        average: Math.round(
          counted.reduce((s, m) => s + m.spent, 0) / counted.length,
        ),
        months: counted.map((m) => m.month),
      }
    : null;

  const latest = list[0] ? balanceView(list[0]) : null;
  let runway: CashView['runway'] = null;
  if (latest && burn && burn.average > 0) {
    const months = Math.max(0, latest.amount) / burn.average;
    runway = {
      months: Math.round(months * 10) / 10,
      until: addMonths(latest.month, Math.floor(months)),
    };
  }

  return {
    companyId,
    today,
    balances: list.map(balanceView),
    spending,
    burn,
    runway,
    latest,
    missing: list.some((b) => b.month === thisMonth) ? null : thisMonth,
  };
}

/** Types in (or corrects) the balance on the 1st of a month. */
export async function saveBalance(
  actor: SessionUser,
  companyId: string,
  body: Record<string, any>,
) {
  const today = todayIst();
  const month = isDay(body.month) ? `${body.month.slice(0, 7)}-01` : null;
  if (!month) throw new PaymentError(400, 'Which month is the balance for?');
  if (month > thisMonthOf(today))
    throw new PaymentError(400, 'That month hasn’t started yet.');
  const amount = Math.round(Number(body.amount));
  if (
    body.amount === '' ||
    body.amount === null ||
    !Number.isFinite(amount) ||
    Math.abs(amount) > MAX_BALANCE
  )
    throw new PaymentError(400, 'Put in the balance in rupees.');
  const { balances } = await budgetCollections();
  const at = nowIso();
  await balances.updateOne(
    { companyId, month },
    {
      $set: {
        amount,
        note: asText(body.note, 200),
        byUserId: actor.id,
        byName: actor.name ?? null,
        updatedAt: at,
      },
      $setOnInsert: { companyId, month, createdAt: at },
    },
    { upsert: true },
  );
  await recordHistory(
    companyId,
    actor,
    'cash',
    `Bank balance on 1 ${longMonthName(month)}: ${formatAmount(amount)}`,
  );
}

export async function removeBalance(
  actor: SessionUser,
  companyId: string,
  body: Record<string, any>,
) {
  const month = isDay(body.month) ? body.month : null;
  if (!month) throw new PaymentError(400, 'Which month?');
  const { balances } = await budgetCollections();
  const res = await balances.deleteOne({ companyId, month });
  if (res.deletedCount)
    await recordHistory(
      companyId,
      actor,
      'cash',
      `Deleted the bank balance on 1 ${longMonthName(month)}`,
    );
}

/**
 * On the first days of a month, owners of companies that keep their bank
 * balance here are reminded to type in this month's, once.
 */
export async function runCashReminders({ dryRun = false } = {}) {
  const today = todayIst();
  if (Number(today.slice(8, 10)) > REMIND_UNTIL_DAY)
    return { cashReminders: 0 };
  const month = thisMonthOf(today);
  const { balances } = await budgetCollections();
  const companies: string[] = await balances.distinct('companyId', {
    month: { $lt: month },
  });
  let sent = 0;
  for (const companyId of companies) {
    try {
      if (await balances.findOne({ companyId, month })) continue;
      if (dryRun) {
        sent++;
        continue;
      }
      // Marked on the latest balance first, so a second run sends nothing.
      const latest = await balances.findOne(
        { companyId },
        { sort: { month: -1 } },
      );
      if (!latest) continue;
      const res = await balances.updateOne(
        { _id: latest._id, remindedFor: { $ne: month } },
        { $set: { remindedFor: month } },
      );
      if (!res.modifiedCount) continue;
      const owners = await companyOwners(companyId);
      await notify(
        owners.map((o) => o.userId),
        {
          title: 'What’s in the bank?',
          body: `Type in the balance on 1 ${longMonthName(month)} to keep the runway right.`,
          url: '/admin?tab=budget&view=cash',
          matchId: companyId,
          matchType: 'BudgetBalance',
          tag: `balance-${companyId}-${month}`,
        },
      );
      sent++;
    } catch (e) {
      console.error('[budget] balance reminder', companyId, e);
    }
  }
  return { cashReminders: sent };
}
