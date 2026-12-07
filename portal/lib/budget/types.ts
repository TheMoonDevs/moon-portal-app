import type { LogEntry, PayCycle } from '@/lib/payments/types';

import { addMonths, type BudgetPeriod, type PeriodRange } from './periods';

/*
 * Budget planning in Admin > Administration > Budget. Owners only
 * (Subhakar, 5 Dec 2026: "admin department" means the company owners).
 * One budget per company, in rupees, on the April–March year. Expenses
 * only for now; income comes later.
 *
 * Where the money comes from:
 *   - Payments: what was marked paid counts as spent (pay, trial pay and
 *     one-offs under People, claims under Reimbursements); what is due is
 *     committed.
 *   - Expenses: bills and other spending typed in here, each with an
 *     optional photo or PDF of the bill.
 *   - Subscriptions: each renewal is expected (committed) until someone
 *     confirms it, which records it as an expense.
 */

/** Categories the Budget fills on its own. */
export type SystemCategory = 'people' | 'claims' | 'other';

/** What happens once a category is over its plan. */
export type OverPlanRule = 'warn' | 'ask';

export interface CategoryView {
  id: string;
  name: string;
  /** A sub-category's parent; sub-categories go one level deep. */
  parentId: string | null;
  system: SystemCategory | null;
  archived: boolean;
  overPlan: OverPlanRule;
}

export const DEFAULT_CATEGORIES: Array<{
  name: string;
  system?: SystemCategory;
}> = [
  { name: 'People', system: 'people' },
  { name: 'Reimbursements', system: 'claims' },
  { name: 'Software and tools' },
  { name: 'Marketing' },
  { name: 'Equipment' },
  { name: 'Office and rent' },
  { name: 'Legal and accounts' },
  { name: 'Contractors' },
  { name: 'Travel' },
  { name: 'Taxes' },
  { name: 'Other', system: 'other' },
];

export interface BillFile {
  name: string;
  type: string;
  size: number;
}

export interface ExpenseView {
  id: string;
  title: string;
  vendor: string | null;
  amount: number;
  spentOn: string;
  categoryId: string;
  note: string | null;
  bill: BillFile | null;
  /** A subscription's confirmed renewal. */
  subscriptionId: string | null;
  /** Filled in from the bill by Claude, then checked by a person. */
  readFromBill: boolean;
  addedByName: string | null;
  addedAt: string;
}

export type SubCycle = 'MONTHLY' | 'QUARTERLY' | 'YEARLY';

export const SUB_CYCLES: SubCycle[] = ['MONTHLY', 'QUARTERLY', 'YEARLY'];

export const SUB_CYCLE_LABEL: Record<SubCycle, string> = {
  MONTHLY: 'Every month',
  QUARTERLY: 'Every 3 months',
  YEARLY: 'Every year',
};

export const SUB_CYCLE_PER: Record<SubCycle, string> = {
  MONTHLY: 'a month',
  QUARTERLY: 'every 3 months',
  YEARLY: 'a year',
};

export const SUB_CYCLE_MONTHS: Record<SubCycle, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  YEARLY: 12,
};

export interface SubscriptionView {
  id: string;
  name: string;
  vendor: string | null;
  amount: number;
  cycle: SubCycle;
  /** The next renewal, expected until confirmed. */
  nextOn: string;
  categoryId: string;
  note: string | null;
  active: boolean;
  /** The renewal date has come: did it renew? */
  waiting: boolean;
  lastRenewedOn: string | null;
}

/** Spent and committed for one category (parents include their subs). */
export interface CategoryLine {
  categoryId: string;
  spent: number;
  committed: number;
}

export interface MonthBar {
  /** The month's first day. */
  month: string;
  spent: number;
  committed: number;
}

export type UpcomingKind = 'pay' | 'monday' | 'renewal';

export interface UpcomingItem {
  kind: UpcomingKind;
  on: string;
  title: string;
  detail: string;
  amount: number;
}

export interface OtherCurrency {
  currency: string;
  amount: number;
  count: number;
}

export interface BudgetView {
  companyId: string;
  companyName: string;
  today: string;
  fy: { start: string; label: string };
  range: PeriodRange;
  totals: { spent: number; committed: number };
  lines: CategoryLine[];
  months: MonthBar[];
  /** The year's plan, if one has been started. */
  plan: PlanSummary | null;
  /** The year's closed months, as their first days. */
  closed: string[];
  upcoming: UpcomingItem[];
  categories: CategoryView[];
  expenses: ExpenseView[];
  subscriptions: SubscriptionView[];
  /** Payments not in rupees, left out of the sums. */
  otherCurrencies: OtherCurrency[];
  /** Whether bills can be read by Claude. */
  canReadBills: boolean;
}

export interface CompanyTotals {
  companyId: string;
  name: string;
  spent: number;
  committed: number;
  /** The People category's spent, to compare payroll across companies. */
  people: number;
}

export interface AllCompaniesView {
  today: string;
  range: PeriodRange;
  companies: CompanyTotals[];
  totals: { spent: number; committed: number; people: number };
}

/** What Claude read off a bill, for the person to check. */
export interface BillReading {
  title: string | null;
  vendor: string | null;
  amount: number | null;
  currency: string | null;
  spentOn: string | null;
  categoryId: string | null;
}

/* ---------------------------------- plan ---------------------------------- */

/**
 * One top-level category's plan for the financial year: an amount for each
 * month, April first. Sub-categories count towards their parent's plan.
 */
export interface PlanLine {
  categoryId: string;
  months: number[];
}

export type PlanStatus = 'DRAFT' | 'APPROVED';

/** A person the company means to hire, counted in the people forecast. */
export interface PlannedHire {
  id: string;
  title: string;
  monthlyPay: number;
  /** The month they start (its first day). Their first pay is the month after. */
  startMonth: string;
  /** The job opening it is for, if any. */
  openingId: string | null;
  /** Hired: their real pay counts from now on, not this. */
  filled: {
    userId: string | null;
    name: string | null;
    on: string;
    /** Spotted from the opening's onboarding, not marked by hand. */
    auto: boolean;
  } | null;
}

/** What the Overview needs of the plan. */
export interface PlanSummary {
  status: PlanStatus;
  lines: PlanLine[];
  revised: boolean;
}

export interface PlanView extends PlanSummary {
  fy: string;
  hires: PlannedHire[];
  approved: { at: string; byName: string | null } | null;
  /** The plan as first approved, kept once it is revised. */
  original: { lines: PlanLine[]; at: string } | null;
  /** Changes since it was approved. */
  revisions: number;
  log: LogEntry[];
  updatedAt: string;
}

/** One Paid person's pay through the year, by the month it is paid. */
export interface ForecastPerson {
  userId: string;
  name: string;
  avatar: string | null;
  months: number[];
  total: number;
  /** Their pay a month (or a week, a fortnight) now. */
  rateNow: number;
  cycle: PayCycle;
  /** Pay changes that start in this year. */
  changes: Array<{ from: string; amount: number }>;
  startDate: string;
  endDate: string | null;
}

export interface PlanPage {
  companyId: string;
  companyName: string;
  today: string;
  fy: { start: string; label: string };
  categories: CategoryView[];
  plan: PlanView | null;
  /** This year so far per top-level category, month by month. */
  actual: Array<{ categoryId: string; spent: number[]; committed: number[] }>;
  forecast: {
    people: ForecastPerson[];
    /** Planned hires not yet filled, month by month. */
    hires: number[];
    months: number[];
    total: number;
  };
  lastYear: {
    label: string;
    /**
     * What each top-level category spent last year, month by month. While
     * that year is still running, months from `estimatedFrom` on are each
     * category's monthly average so far.
     */
    spent: PlanLine[];
    estimatedFrom: string | null;
    plan: PlanLine[] | null;
  };
  /** Open job openings, to link a planned hire to. */
  openings: Array<{ id: string; title: string }>;
  /** Paid people, to mark a planned hire as filled by. */
  people: Array<{ userId: string; name: string }>;
}

/* ---------------------------------- cash ---------------------------------- */

export interface BalanceView {
  /** The month's first day: the balance on the 1st. */
  month: string;
  amount: number;
  note: string | null;
  byName: string | null;
  at: string;
}

export interface CashView {
  companyId: string;
  today: string;
  /** Newest first. */
  balances: BalanceView[];
  /** Spending in each of the last full months, oldest first. */
  spending: Array<{ month: string; spent: number }>;
  /** The average of the months burn is worked from (up to 3). */
  burn: { average: number; months: string[] } | null;
  /** How long the latest balance lasts at that burn. */
  runway: { months: number; until: string } | null;
  /** The latest balance's month, and whether this month's is still missing. */
  latest: BalanceView | null;
  missing: string | null;
}

/* ------------------------------ month close ------------------------------ */

export interface MonthClose {
  month: string;
  label: string;
  locked: { at: string; byName: string | null } | null;
  notes: Array<{ categoryId: string; text: string }>;
  /** Payments due in the month and still not paid. */
  unpaid: { count: number; amount: number };
  /** Subscription renewals in the month not yet marked renewed or not. */
  renewals: Array<{ id: string; name: string; on: string; amount: number }>;
  expenses: { count: number; amount: number; withoutBill: number };
  /** Top-level categories over their plan that month. */
  over: Array<{ categoryId: string; planned: number; actual: number }>;
}

/* --------------------------------- reports -------------------------------- */

export interface ReportRow {
  categoryId: string;
  name: string;
  planned: number;
  actual: number;
  /** The same period before, for the biggest changes. */
  before: number;
  note: string | null;
}

/** A report as it was made: the numbers don't change after. */
export interface BudgetReport {
  companyName: string;
  label: string;
  /** The period before, that changes are measured against. */
  beforeLabel: string;
  planned: number;
  actual: number;
  rows: ReportRow[];
  people: { actual: number; share: number };
  cash: {
    balance: number | null;
    balanceOn: string | null;
    burn: number | null;
    runway: number | null;
  };
}

export interface ReportSummary {
  id: string;
  period: 'month' | 'quarter' | 'year';
  from: string;
  to: string;
  label: string;
  planned: number;
  actual: number;
  createdAt: string;
}

/* --------------------------------- history -------------------------------- */

export type HistoryArea =
  | 'plan'
  | 'expense'
  | 'subscription'
  | 'category'
  | 'cash'
  | 'month';

export interface HistoryEntry {
  id: string;
  area: HistoryArea;
  text: string;
  byName: string | null;
  at: string;
}

/** Owners' check before money goes out: what is left of a category's plan. */
export interface BudgetCheck {
  categoryId: string;
  name: string;
  month: string;
  planned: number;
  /** Spent and still to pay in that month, before this. */
  used: number;
  /** What is left after this; below zero is over. */
  left: number;
  rule: OverPlanRule;
}

export type { BudgetPeriod, PeriodRange };

export const expenseBillUrl = (id: string) => `/api/budget/expenses/${id}/bill`;

/** "₹1.2L", "₹12K", "₹850": short rupees for axes and tight spots. */
export function shortRupees(n: number) {
  const a = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (a >= 1_00_00_000) return `${sign}₹${trim(a / 1_00_00_000)}Cr`;
  if (a >= 1_00_000) return `${sign}₹${trim(a / 1_00_000)}L`;
  if (a >= 1000) return `${sign}₹${trim(a / 1000)}K`;
  return `${sign}₹${Math.round(a)}`;
}

const trim = (x: number) =>
  x >= 100 ? String(Math.round(x)) : String(Math.round(x * 10) / 10);

/** The 12 months of a plan line, each a whole number of rupees. */
export const emptyMonths = () => Array.from({ length: 12 }, () => 0);

export const sumOf = (list: number[]) => list.reduce((s, n) => s + n, 0);

/** A year amount spread over 12 months, the odd rupees in the first ones. */
export function spreadYear(total: number) {
  const each = Math.floor(total / 12);
  const extra = total - each * 12;
  return Array.from({ length: 12 }, (_, i) => each + (i < extra ? 1 : 0));
}

/** Month indexes (0 = April) of a financial year that fall in a range. */
export function monthIndexes(fy: string, from: string, to: string) {
  const start = `${from.slice(0, 7)}-01`;
  const out: number[] = [];
  for (let i = 0; i < 12; i++) {
    const first = addMonths(fy, i);
    if (first >= start && first <= to) out.push(i);
  }
  return out;
}

/** A plan's total for some months, over every line. */
export const plannedIn = (lines: PlanLine[], months: number[]) =>
  lines.reduce(
    (s, l) => s + months.reduce((t, i) => t + (l.months[i] ?? 0), 0),
    0,
  );

/** A planned hire's pay by month: from the month after they start. */
export function hireMonths(fy: string, h: PlannedHire) {
  const months = emptyMonths();
  if (h.filled) return months;
  const firstPay = addMonths(h.startMonth, 1);
  for (let i = 0; i < 12; i++)
    if (addMonths(fy, i) >= firstPay) months[i] = h.monthlyPay;
  return months;
}
