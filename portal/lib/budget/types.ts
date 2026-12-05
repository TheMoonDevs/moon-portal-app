import type { BudgetPeriod, PeriodRange } from './periods';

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

export interface CategoryView {
  id: string;
  name: string;
  /** A sub-category's parent; sub-categories go one level deep. */
  parentId: string | null;
  system: SystemCategory | null;
  archived: boolean;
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
