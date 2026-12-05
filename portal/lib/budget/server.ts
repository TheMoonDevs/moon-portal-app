import { claudeReady } from '@/lib/ai/claude';
import { addDays, todayIst } from '@/lib/payments/schedule';
import type { PaymentDoc } from '@/lib/payments/store';
import { collections as paymentCollections } from '@/lib/payments/store';

import {
  addMonths,
  fyLabel,
  fyMonths,
  fyStart,
  monthEnd,
  type PeriodRange,
} from './periods';
import {
  budgetCollections,
  type CategoryDoc,
  categoryView,
  companyCategories,
  type ExpenseDoc,
  ownedCompanies,
  type SubscriptionDoc,
  systemCategoryId,
} from './store';
import {
  type AllCompaniesView,
  type BudgetView,
  type CategoryLine,
  type CompanyTotals,
  type ExpenseView,
  type OtherCurrency,
  SUB_CYCLE_LABEL,
  SUB_CYCLE_MONTHS,
  type SubCycle,
  type SubscriptionView,
  type UpcomingItem,
} from './types';

/*
 * The numbers on the Budget tab. Every rupee is an entry on a day:
 *   spent      a payment marked paid (on the day it was paid), or an expense
 *   committed  a payment still due, or a subscription renewal not yet
 *              confirmed, on its date, or today if that has passed
 * A period's numbers are the entries that fall in it.
 */

export interface Entry {
  on: string;
  amount: number;
  categoryId: string;
  spent: boolean;
}

const UPCOMING_DAYS = 30;

/** The renewal after `day`: same day of the month, kept inside short months. */
export function nextRenewal(day: string, cycle: SubCycle) {
  const first = addMonths(day, SUB_CYCLE_MONTHS[cycle]);
  const end = monthEnd(first);
  const d = Math.min(Number(day.slice(8, 10)), Number(end.slice(8, 10)));
  return `${first.slice(0, 8)}${String(d).padStart(2, '0')}`;
}

/** A subscription's expected renewals from its next date up to `until`. */
export function renewalsUntil(sub: SubscriptionDoc, until: string) {
  const out: string[] = [];
  let day = sub.nextOn;
  while (day <= until && out.length < 400) {
    out.push(day);
    day = nextRenewal(day, sub.cycle);
  }
  return out;
}

const paymentCategory = (p: PaymentDoc, cats: CategoryDoc[]) =>
  p.kind === 'CLAIM'
    ? systemCategoryId(cats, 'claims')
    : systemCategoryId(cats, 'people');

/**
 * Every entry of a company's financial year, plus what the next 30 days
 * hold. Payments in other currencies are counted apart, not added in.
 */
export async function companyEntries(
  companyId: string,
  fy: string,
  today: string,
) {
  const { payments } = await paymentCollections();
  const { expenses, subscriptions } = await budgetCollections();
  const cats = await companyCategories(companyId);
  const fyEnd = monthEnd(addMonths(fy, 11));
  const soon = addDays(today, UPCOMING_DAYS);
  const until = fyEnd > soon ? fyEnd : soon;

  const [paid, due, spending, subs] = await Promise.all([
    payments
      .find({ companyId, status: 'PAID', 'paid.on': { $gte: fy, $lte: fyEnd } })
      .toArray(),
    payments
      .find({ companyId, status: 'DUE', dueOn: { $lte: until } })
      .toArray(),
    expenses
      .find({ companyId, spentOn: { $gte: fy, $lte: fyEnd } })
      .sort({ spentOn: -1, createdAt: -1 })
      .toArray(),
    subscriptions.find({ companyId }).sort({ active: -1, nextOn: 1 }).toArray(),
  ]);

  const entries: Entry[] = [];
  const other = new Map<string, OtherCurrency>();
  const countOther = (p: PaymentDoc) => {
    const o = other.get(p.currency) ?? {
      currency: p.currency,
      amount: 0,
      count: 0,
    };
    o.amount += p.total;
    o.count += 1;
    other.set(p.currency, o);
  };
  for (const p of paid) {
    if (p.currency !== 'INR') countOther(p);
    else
      entries.push({
        on: p.paid?.on ?? p.dueOn,
        amount: p.total,
        categoryId: paymentCategory(p, cats),
        spent: true,
      });
  }
  for (const p of due) {
    const on = p.dueOn < today ? today : p.dueOn;
    if (on < fy || on > fyEnd) continue;
    if (p.currency !== 'INR') countOther(p);
    else
      entries.push({
        on,
        amount: p.total,
        categoryId: paymentCategory(p, cats),
        spent: false,
      });
  }
  for (const e of spending)
    entries.push({
      on: e.spentOn,
      amount: e.amount,
      categoryId: e.categoryId,
      spent: true,
    });
  for (const s of subs) {
    if (!s.active) continue;
    for (const day of renewalsUntil(s, fyEnd)) {
      const on = day < today ? today : day;
      if (on < fy) continue;
      entries.push({
        on,
        amount: s.amount,
        categoryId: s.categoryId,
        spent: false,
      });
    }
  }

  return {
    cats,
    fyEnd,
    entries,
    due,
    subs,
    spending,
    otherCurrencies: Array.from(other.values()),
  };
}

/** Each category's top-level category: itself, or its parent. */
export function topLevelOf(cats: CategoryDoc[]) {
  const map = new Map<string, string>();
  for (const c of cats)
    map.set(c._id.toString(), c.parentId ?? c._id.toString());
  return (id: string) => map.get(id) ?? '';
}

export const inRange = (e: Entry, r: { from: string; to: string }) =>
  e.on >= r.from && e.on <= r.to;

function totalsOf(entries: Entry[]) {
  let spent = 0;
  let committed = 0;
  for (const e of entries) {
    if (e.spent) spent += e.amount;
    else committed += e.amount;
  }
  return { spent, committed };
}

/** What the next 30 days hold: pay dates, Monday payments, renewals. */
function upcomingOf(
  due: PaymentDoc[],
  subs: SubscriptionDoc[],
  today: string,
): UpcomingItem[] {
  const soon = addDays(today, UPCOMING_DAYS);
  const items: UpcomingItem[] = [];
  const groups = new Map<string, PaymentDoc[]>();
  for (const p of due) {
    if (p.dueOn > soon || p.currency !== 'INR') continue;
    const k = `${p.kind === 'SALARY' ? 'pay' : 'monday'}|${p.dueOn}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  groups.forEach((list, k) => {
    const [kind, on] = k.split('|') as ['pay' | 'monday', string];
    const people = new Set(list.map((p) => p.userId ?? p.name)).size;
    const claims = list.filter((p) => p.kind === 'CLAIM').length;
    const others = list.length - claims;
    items.push({
      kind,
      on,
      title: kind === 'pay' ? 'Pay day' : 'Monday payments',
      detail:
        kind === 'pay'
          ? `${people} ${people === 1 ? 'person' : 'people'}`
          : [
              claims && `${claims} ${claims === 1 ? 'claim' : 'claims'}`,
              others &&
                `${others} other ${others === 1 ? 'payment' : 'payments'}`,
            ]
              .filter(Boolean)
              .join(', '),
      amount: list.reduce((s, p) => s + p.total, 0),
    });
  });
  for (const s of subs) {
    if (!s.active) continue;
    for (const day of renewalsUntil(s, soon)) {
      // Renewals already past wait at the top of the tab instead.
      if (day < today) continue;
      items.push({
        kind: 'renewal',
        on: day,
        title: s.name,
        detail: `Renews ${SUB_CYCLE_LABEL[s.cycle].toLowerCase()}`,
        amount: s.amount,
      });
    }
  }
  return items.sort((a, b) => a.on.localeCompare(b.on) || b.amount - a.amount);
}

export const expenseView = (e: ExpenseDoc): ExpenseView => ({
  id: e._id.toString(),
  title: e.title,
  vendor: e.vendor,
  amount: e.amount,
  spentOn: e.spentOn,
  categoryId: e.categoryId,
  note: e.note,
  bill: e.bill
    ? { name: e.bill.name, type: e.bill.type, size: e.bill.size }
    : null,
  subscriptionId: e.subscriptionId,
  readFromBill: !!e.readFromBill,
  addedByName: e.addedByName,
  addedAt: e.createdAt,
});

export const subscriptionView = (
  s: SubscriptionDoc,
  today: string,
): SubscriptionView => ({
  id: s._id.toString(),
  name: s.name,
  vendor: s.vendor,
  amount: s.amount,
  cycle: s.cycle,
  nextOn: s.nextOn,
  categoryId: s.categoryId,
  note: s.note,
  active: s.active,
  waiting: s.active && s.nextOn <= today,
  lastRenewedOn: s.lastRenewedOn,
});

/** The Budget tab for one company and period. */
export async function budgetView(
  company: { id: string; name: string },
  range: PeriodRange,
): Promise<BudgetView> {
  const today = todayIst();
  const fy = fyStart(range.from);
  const { plans, months } = await budgetCollections();
  const [data, plan, closed] = await Promise.all([
    companyEntries(company.id, fy, today),
    plans.findOne({ companyId: company.id, fy }),
    months
      .find(
        {
          companyId: company.id,
          month: { $gte: fy, $lte: monthEnd(addMonths(fy, 11)) },
          locked: { $ne: null },
        },
        { projection: { month: 1 } },
      )
      .toArray(),
  ]);
  const inPeriod = data.entries.filter((e) => inRange(e, range));

  const lines = new Map<string, CategoryLine>();
  for (const e of inPeriod) {
    const line = lines.get(e.categoryId) ?? {
      categoryId: e.categoryId,
      spent: 0,
      committed: 0,
    };
    if (e.spent) line.spent += e.amount;
    else line.committed += e.amount;
    lines.set(e.categoryId, line);
  }

  return {
    companyId: company.id,
    companyName: company.name,
    today,
    fy: { start: fy, label: fyLabel(fy) },
    range,
    totals: totalsOf(inPeriod),
    lines: Array.from(lines.values()),
    months: fyMonths(fy).map((month) => ({
      month,
      ...totalsOf(
        data.entries.filter((e) =>
          inRange(e, { from: month, to: monthEnd(month) }),
        ),
      ),
    })),
    plan: plan
      ? {
          status: plan.status,
          lines: plan.lines,
          revised: plan.revisions > 0,
        }
      : null,
    closed: closed.map((m) => m.month).sort(),
    upcoming: upcomingOf(data.due, data.subs, today),
    categories: data.cats.map(categoryView),
    expenses: data.spending
      .filter((e) => e.spentOn >= range.from && e.spentOn <= range.to)
      .map(expenseView),
    subscriptions: data.subs.map((s) => subscriptionView(s, today)),
    otherCurrencies: data.otherCurrencies,
    canReadBills: claudeReady(),
  };
}

/** Every company the person owns, side by side, for one period. */
export async function allCompaniesView(
  userId: string,
  range: PeriodRange,
): Promise<AllCompaniesView> {
  const today = todayIst();
  const fy = fyStart(range.from);
  const companies = await ownedCompanies(userId);
  const rows: CompanyTotals[] = [];
  for (const c of companies) {
    const data = await companyEntries(c.id, fy, today);
    const people = systemCategoryId(data.cats, 'people');
    const inPeriod = data.entries.filter((e) => inRange(e, range));
    rows.push({
      companyId: c.id,
      name: c.name,
      ...totalsOf(inPeriod),
      people: inPeriod
        .filter((e) => e.spent && e.categoryId === people)
        .reduce((s, e) => s + e.amount, 0),
    });
  }
  return {
    today,
    range,
    companies: rows,
    totals: {
      spent: rows.reduce((s, r) => s + r.spent, 0),
      committed: rows.reduce((s, r) => s + r.committed, 0),
      people: rows.reduce((s, r) => s + r.people, 0),
    },
  };
}
