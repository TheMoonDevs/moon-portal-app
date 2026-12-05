import { moveTask } from '@/lib/daywork/server';
import { db } from '@/lib/mongodb/db-client';
import { todayIst } from '@/lib/payments/schedule';
import {
  asText,
  collections as paymentCollections,
  mondayTaskUser,
  nowIso,
  PaymentError,
} from '@/lib/payments/store';
import { formatAmount } from '@/lib/payments/types';
import type { SessionUser } from '@/lib/permissions/server';
import {
  OPEN_TASK_STATUSES,
  type Task,
  TASK_SIZE,
  TASK_STATUS,
} from '@/models/workspace';

import { monthOf } from './locks';
import { addMonths, fyStart, longMonthName, monthEnd } from './periods';
import { makeReports } from './reports';
import { companyEntries, topLevelOf } from './server';
import { budgetCollections, companyCategories, recordHistory } from './store';
import type { MonthClose } from './types';

/*
 * Month close (Subhakar's plan, #48). On the 1st the company owner who
 * gets the Monday payments task also gets one to close the month just
 * ended: check every bill is in, say in one line why any category went over
 * its plan, then lock the month so its numbers stop changing (lib/budget/
 * locks). Closing makes the month's report, and the quarter's and year's
 * when it ends one (lib/budget/reports). An owner can reopen a month; that
 * is kept in the budget's history.
 */

export const CLOSE_URL = (month: string) => `/admin?tab=budget&close=${month}`;
/** The close task is made on the first days of the month, once. */
const TASK_UNTIL_DAY = 5;

const money = (n: number) => formatAmount(n, 'INR');

/** What closing a month needs: what's left to pay, and what went over. */
export async function monthClose(
  companyId: string,
  month: string,
): Promise<MonthClose> {
  const first = monthOf(month);
  const last = monthEnd(first);
  const today = todayIst();
  const fy = fyStart(first);
  const { months, plans, expenses, subscriptions } = await budgetCollections();
  const { payments } = await paymentCollections();
  const [doc, plan, cats, data, unpaid, spending, subs] = await Promise.all([
    months.findOne({ companyId, month: first }),
    plans.findOne({ companyId, fy }),
    companyCategories(companyId),
    companyEntries(companyId, fy, today),
    payments
      .find({ companyId, status: 'DUE', dueOn: { $gte: first, $lte: last } })
      .toArray(),
    expenses
      .find({ companyId, spentOn: { $gte: first, $lte: last } })
      .toArray(),
    subscriptions
      .find({ companyId, active: true, nextOn: { $lte: last } })
      .toArray(),
  ]);

  const top = topLevelOf(cats);
  const actual = new Map<string, number>();
  for (const e of data.entries) {
    if (!e.spent || e.on < first || e.on > last) continue;
    const id = top(e.categoryId);
    if (id) actual.set(id, (actual.get(id) ?? 0) + e.amount);
  }
  const i =
    (Number(first.slice(0, 4)) - Number(fy.slice(0, 4))) * 12 +
    Number(first.slice(5, 7)) -
    4;
  const over = (plan?.lines ?? [])
    .map((l) => ({
      categoryId: l.categoryId,
      planned: l.months[i] ?? 0,
      actual: actual.get(l.categoryId) ?? 0,
    }))
    .filter((r) => r.planned > 0 && r.actual > r.planned)
    .sort((a, b) => b.actual - b.planned - (a.actual - a.planned));

  return {
    month: first,
    label: longMonthName(first),
    locked: doc?.locked
      ? { at: doc.locked.at, byName: doc.locked.byName }
      : null,
    notes: doc?.notes ?? [],
    unpaid: {
      count: unpaid.length,
      amount: unpaid
        .filter((p) => p.currency === 'INR')
        .reduce((s, p) => s + p.total, 0),
    },
    renewals: subs.map((s) => ({
      id: s._id.toString(),
      name: s.name,
      on: s.nextOn,
      amount: s.amount,
    })),
    expenses: {
      count: spending.length,
      amount: spending.reduce((s, e) => s + e.amount, 0),
      withoutBill: spending.filter((e) => !e.bill).length,
    },
    over,
  };
}

/**
 * Locks a month that is over: `{ month, notes: { [categoryId]: text } }`.
 * Each category over its plan needs its one line.
 */
export async function closeMonth(
  actor: SessionUser,
  companyId: string,
  body: Record<string, any>,
) {
  const month =
    typeof body.month === 'string' && /^\d{4}-\d{2}-01$/.test(body.month)
      ? body.month
      : null;
  if (!month) throw new PaymentError(400, 'Which month?');
  if (month >= monthOf(todayIst()))
    throw new PaymentError(400, `${longMonthName(month)} isn’t over yet.`);
  const state = await monthClose(companyId, month);
  if (state.locked)
    throw new PaymentError(409, `${state.label} is already closed.`);
  const raw: Record<string, unknown> =
    body.notes && typeof body.notes === 'object' ? body.notes : {};
  const cats = await companyCategories(companyId);
  const notes = state.over.map((o) => ({
    categoryId: o.categoryId,
    text: asText(raw[o.categoryId], 200) ?? '',
  }));
  const missing = notes.find((n) => !n.text);
  if (missing) {
    const name =
      cats.find((c) => c._id.toString() === missing.categoryId)?.name ??
      'A category';
    throw new PaymentError(
      400,
      `${name} went over its plan: say why in one line.`,
    );
  }
  const { months } = await budgetCollections();
  const at = nowIso();
  const res = await months
    .updateOne(
      { companyId, month, locked: null },
      {
        $set: {
          locked: { at, byUserId: actor.id, byName: actor.name ?? null },
          notes,
          updatedAt: at,
        },
        $setOnInsert: { companyId, month, createdAt: at },
      },
      { upsert: true },
    )
    .catch((e) => {
      // Locked by someone else between the check and now.
      if (e?.code === 11000)
        throw new PaymentError(409, `${state.label} is already closed.`);
      throw e;
    });
  if (!res.modifiedCount && !res.upsertedCount)
    throw new PaymentError(409, `${state.label} is already closed.`);

  const why = notes
    .map((n) => {
      const name = cats.find((c) => c._id.toString() === n.categoryId)?.name;
      return `${name}: ${n.text}`;
    })
    .join('; ');
  await recordHistory(
    companyId,
    actor,
    'month',
    `Closed ${state.label}${why ? `. Over plan: ${why}` : ''}`,
  );
  await finishCloseTask(companyId, month, actor.id);
  await makeReports(companyId, month).catch((e) =>
    console.error('[budget] reports', companyId, month, e),
  );
}

/** Opens a closed month again: `{ month, reason }`. */
export async function reopenMonth(
  actor: SessionUser,
  companyId: string,
  body: Record<string, any>,
) {
  const month = typeof body.month === 'string' ? body.month : '';
  const reason = asText(body.reason, 200);
  if (!reason) throw new PaymentError(400, 'Say why it is reopened.');
  const { months } = await budgetCollections();
  const res = await months.updateOne(
    { companyId, month, locked: { $ne: null } },
    { $set: { locked: null, updatedAt: nowIso() } },
  );
  if (!res.modifiedCount)
    throw new PaymentError(409, 'That month isn’t closed.');
  await recordHistory(
    companyId,
    actor,
    'month',
    `Reopened ${longMonthName(month)}: ${reason}`,
  );
}

/* --------------------------------- the task -------------------------------- */

const taskKey = (companyId: string, month: string) =>
  `${companyId}:${month.slice(0, 7)}`;

async function finishCloseTask(
  companyId: string,
  month: string,
  userId: string,
) {
  try {
    const task: Task | null = await db.task.findFirst({
      where: { budgetMonth: taskKey(companyId, month) },
    });
    if (task && OPEN_TASK_STATUSES.includes(task.status))
      await moveTask(task, 'done', {
        userId: task.ownerId || userId,
        by: 'budget',
        note: `${longMonthName(month)} is closed`,
      });
  } catch (e) {
    console.error('[budget] close task', companyId, month, e);
  }
}

const coreProjectId = async (companyId: string) => {
  const projects: { id: string; isCore?: boolean }[] =
    await db.project.findMany({
      where: { companyId, status: { notIn: ['ARCHIVED'] } },
      select: { id: true, isCore: true },
    });
  return projects.find((p) => p.isCore)?.id ?? null;
};

/** Companies that keep their budget here: a plan, recent bills or a balance. */
async function budgetCompanies(today: string) {
  const { plans, expenses, balances } = await budgetCollections();
  const since = addMonths(monthOf(today), -3);
  const lists: string[][] = await Promise.all([
    plans.distinct('companyId', { fy: fyStart(today) }),
    expenses.distinct('companyId', { spentOn: { $gte: since } }),
    balances.distinct('companyId', {}),
  ]);
  return Array.from(new Set(lists.flat()));
}

/**
 * On the first days of a month, the owner who gets the Monday payments task
 * gets one to close the month just ended, once per company and month.
 */
export async function runCloseTasks({ dryRun = false } = {}) {
  const today = todayIst();
  if (Number(today.slice(8, 10)) > TASK_UNTIL_DAY) return { closeTasks: 0 };
  const month = addMonths(monthOf(today), -1);
  const { months } = await budgetCollections();
  let made = 0;
  for (const companyId of await budgetCompanies(today)) {
    try {
      const key = taskKey(companyId, month);
      const [existing, closed] = await Promise.all([
        db.task.findFirst({ where: { budgetMonth: key } }),
        months.findOne({ companyId, month, locked: { $ne: null } }),
      ]);
      if (existing || closed) continue;
      if (dryRun) {
        made++;
        continue;
      }
      const owner = await mondayTaskUser(companyId);
      if (!owner) continue;
      const state = await monthClose(companyId, month);
      const steps = [
        `1. Check every bill for ${state.label} is in: ${state.expenses.count} ${state.expenses.count === 1 ? 'expense' : 'expenses'} (${money(state.expenses.amount)})${state.expenses.withoutBill ? `, ${state.expenses.withoutBill} without a bill` : ''}.`,
        state.unpaid.count
          ? `   ${state.unpaid.count} ${state.unpaid.count === 1 ? 'payment' : 'payments'} from ${state.label} still to pay (${money(state.unpaid.amount)}).`
          : null,
        state.renewals.length
          ? `   Did these renew? ${state.renewals.map((r) => r.name).join(', ')}.`
          : null,
        state.over.length
          ? `2. Say in one line why ${state.over.length === 1 ? 'one category' : `${state.over.length} categories`} went over plan.`
          : '2. Nothing went over plan.',
        '3. Lock the month so its numbers stop changing.',
        '',
        `Close it in Admin > Budget: ${CLOSE_URL(month)}`,
      ].filter((l) => l !== null);
      const at = nowIso();
      await db.task.create({
        data: {
          companyId,
          projectId: await coreProjectId(companyId),
          title: `Close the budget for ${state.label}`,
          description: steps.join('\n'),
          size: TASK_SIZE.MINOR,
          status: TASK_STATUS.TODO,
          assigneeIds: [owner.userId],
          ownerId: owner.userId,
          createdById: owner.userId,
          madeBy: 'budget',
          forDate: today,
          budgetMonth: key,
          createdAt: at,
          updatedAt: at,
        },
      });
      // Two runs at once can both make it; keep the first.
      const copies: Task[] = await db.task.findMany({
        where: { budgetMonth: key },
        orderBy: { id: 'asc' },
      });
      for (const copy of copies.slice(1))
        await db.task.delete({ where: { id: copy.id } }).catch(() => null);
      made++;
    } catch (e) {
      console.error('[budget] close task', companyId, e);
    }
  }
  return { closeTasks: made };
}
