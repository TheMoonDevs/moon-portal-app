import { notify } from '@/lib/payments/followUps';
import { todayIst } from '@/lib/payments/schedule';
import {
  companyOwners,
  PaymentError,
  type Person,
  toObjectId,
} from '@/lib/payments/store';
import { formatAmount } from '@/lib/payments/types';
import type { SessionUser } from '@/lib/permissions/server';

import { monthOf } from './locks';
import { fyStart, longMonthName, monthEnd, periodRange } from './periods';
import { companyEntries, type Entry, topLevelOf } from './server';
import {
  budgetCollections,
  type CategoryDoc,
  companyCategories,
  recordHistory,
  systemCategoryId,
} from './store';
import { type BudgetCheck, monthIndexes, type OverPlanRule } from './types';

/*
 * Budget checks (Subhakar's plan, #45 and #46).
 *   - Before money goes out (approving a claim, adding a one-off payment or
 *     an expense), owners see what is left of that category's plan for the
 *     month it lands in.
 *   - Each category has a rule for going over: warn (the default), or ask,
 *     where only an owner can approve something that takes it past its plan.
 *     Others who can approve payments are stopped, and the owners are told.
 *   - Every day, owners hear once when a category reaches 80% and 100% of
 *     its plan for the month or the quarter.
 */

const money = (n: number) => formatAmount(n, 'INR');
const ALERT_AT = [100, 80];

/** Where a payment of this kind lands in the budget. */
export type CheckTarget =
  | { categoryId: string }
  | { system: 'claims' | 'people' };

const resolveCategory = (cats: CategoryDoc[], target: CheckTarget) => {
  const id =
    'categoryId' in target
      ? target.categoryId
      : systemCategoryId(cats, target.system);
  const top = topLevelOf(cats)(id);
  return cats.find((c) => c._id.toString() === top) ?? null;
};

const usedIn = (
  entries: Entry[],
  top: (id: string) => string,
  categoryId: string,
  from: string,
  to: string,
) =>
  entries
    .filter(
      (e) => e.on >= from && e.on <= to && top(e.categoryId) === categoryId,
    )
    .reduce((s, e) => s + e.amount, 0);

/**
 * What is left of a category's plan in the month `on` falls in, after
 * `amount`. Null when the year has no plan for that category. `except` is an
 * expense being edited, so its old amount isn't counted twice.
 */
export async function budgetCheck(
  companyId: string,
  target: CheckTarget,
  amount: number,
  on: string,
  except?: string | null,
): Promise<BudgetCheck | null> {
  const fy = fyStart(on);
  const { plans, expenses } = await budgetCollections();
  const [cats, plan] = await Promise.all([
    companyCategories(companyId),
    plans.findOne({ companyId, fy }),
  ]);
  const cat = resolveCategory(cats, target);
  if (!cat || !plan) return null;
  const id = cat._id.toString();
  const line = plan.lines.find((l) => l.categoryId === id);
  if (!line) return null;
  const month = monthOf(on);
  const [i] = monthIndexes(fy, month, month);
  const planned = line.months[i] ?? 0;
  const top = topLevelOf(cats);
  const { entries } = await companyEntries(companyId, fy, todayIst());
  let used = usedIn(entries, top, id, month, monthEnd(month));
  const old = except ? toObjectId(except) : null;
  if (old) {
    const e = await expenses.findOne({ _id: old, companyId });
    if (e && top(e.categoryId) === id && monthOf(e.spentOn) === month)
      used -= e.amount;
  }
  return {
    categoryId: id,
    name: cat.name,
    month,
    planned,
    used,
    left: planned - used - amount,
    rule: cat.overPlan ?? 'warn',
  };
}

/**
 * Stops someone who isn't an owner from approving what takes a category
 * with the "ask" rule past its plan, and tells the owners.
 */
export async function guardOverPlan(
  actor: SessionUser,
  companyId: string,
  target: CheckTarget,
  amount: number,
  on: string,
  what: string,
) {
  const owners = await companyOwners(companyId);
  if (owners.some((o) => o.userId === actor.id)) return;
  const check = await budgetCheck(companyId, target, amount, on).catch(
    () => null,
  );
  if (!check || check.rule !== 'ask' || check.left >= 0) return;
  const over = money(-check.left);
  const month = longMonthName(check.month);
  await notify(
    owners.map((o: Person) => o.userId),
    {
      title: `${what} needs you: it takes ${check.name} over plan`,
      body: `${actor.name ?? 'Someone'} tried to approve it. It would put ${check.name} ${over} over its plan for ${month}.`,
      url: '/admin?tab=payments',
      matchId: `${companyId}:${check.categoryId}:${check.month}`,
      matchType: 'BudgetOverPlan',
      tag: `over-plan-${companyId}-${check.categoryId}-${Date.now()}`,
    },
  ).catch((e) => console.error('[budget] over plan notify', e));
  throw new PaymentError(
    409,
    `This puts ${check.name} ${over} over its plan for ${month}, so an owner has to approve it. They’ve been told.`,
  );
}

/** Sets a category's rule for going over its plan. */
export async function setOverPlanRule(
  actor: SessionUser,
  companyId: string,
  categoryId: unknown,
  rule: unknown,
) {
  if (rule !== 'warn' && rule !== 'ask')
    throw new PaymentError(400, 'Warn or ask?');
  const { categories } = await budgetCollections();
  const id = toObjectId(categoryId);
  const cat = id ? await categories.findOne({ _id: id, companyId }) : null;
  if (!cat || cat.parentId)
    throw new PaymentError(400, 'Pick a top-level category.');
  if ((cat.overPlan ?? 'warn') === rule) return;
  await categories.updateOne(
    { _id: cat._id },
    {
      $set: {
        overPlan: rule as OverPlanRule,
        updatedAt: new Date().toISOString(),
      },
    },
  );
  await recordHistory(
    companyId,
    actor,
    'category',
    rule === 'ask'
      ? `${cat.name}: going over its plan now needs an owner`
      : `${cat.name}: going over its plan only warns`,
  );
}

/* ---------------------------------- alerts --------------------------------- */

/**
 * Tells the owners once when a category reaches 80% and 100% of its plan
 * for this month or this quarter, counting what is still to pay.
 */
export async function runPlanAlerts({ dryRun = false } = {}) {
  const today = todayIst();
  const fy = fyStart(today);
  const { plans } = await budgetCollections();
  const list = await plans.find({ fy, 'lines.0': { $exists: true } }).toArray();
  let sent = 0;
  for (const plan of list) {
    try {
      const cats = await companyCategories(plan.companyId);
      const top = topLevelOf(cats);
      const { entries } = await companyEntries(plan.companyId, fy, today);
      const done = new Set(plan.alerted ?? []);
      const fresh: string[] = [];
      const messages: Array<{ title: string; body: string; key: string }> = [];
      for (const kind of ['month', 'quarter'] as const) {
        const range = periodRange(kind, today);
        const idx = monthIndexes(fy, range.from, range.to);
        for (const line of plan.lines) {
          const planned = idx.reduce((s, i) => s + (line.months[i] ?? 0), 0);
          if (!planned) continue;
          const used = usedIn(
            entries,
            top,
            line.categoryId,
            range.from,
            range.to,
          );
          const pct = Math.round((used / planned) * 100);
          const level = ALERT_AT.find((a) => pct >= a);
          if (!level) continue;
          const key = `${kind}:${range.from}:${line.categoryId}:${level}`;
          if (done.has(key)) continue;
          // Reaching 100% first also covers 80%.
          fresh.push(key, `${kind}:${range.from}:${line.categoryId}:80`);
          const name =
            cats.find((c) => c._id.toString() === line.categoryId)?.name ??
            'A category';
          const when =
            kind === 'month' ? longMonthName(range.from) : range.label;
          messages.push({
            key,
            title:
              level === 100
                ? `${name} is over its plan for ${when}`
                : `${name} has used ${pct}% of its plan for ${when}`,
            body: `${money(used)} spent and still to pay, of ${money(planned)} planned.`,
          });
        }
      }
      if (!messages.length) continue;
      if (dryRun) {
        sent += messages.length;
        continue;
      }
      const owners = await companyOwners(plan.companyId);
      for (const m of messages)
        await notify(
          owners.map((o) => o.userId),
          {
            title: m.title,
            body: m.body,
            url: '/admin?tab=budget',
            matchId: plan._id.toString(),
            matchType: 'BudgetPlan',
            tag: `plan-alert-${plan.companyId}-${m.key}`,
          },
        );
      sent += messages.length;
      await plans.updateOne(
        { _id: plan._id },
        { $addToSet: { alerted: { $each: fresh } } },
      );
    } catch (e) {
      console.error('[budget] plan alerts', plan.companyId, e);
    }
  }
  return { planAlerts: sent };
}
