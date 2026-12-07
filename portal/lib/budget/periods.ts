/*
 * Budget periods on the Indian financial year (April to March). Pure
 * functions on YYYY-MM-DD days, safe in the browser.
 *   month    a calendar month
 *   quarter  Q1 Apr–Jun, Q2 Jul–Sep, Q3 Oct–Dec, Q4 Jan–Mar
 *   year     the financial year, 1 April to 31 March
 */

export type BudgetPeriod = 'month' | 'quarter' | 'year';

export const BUDGET_PERIODS: BudgetPeriod[] = ['month', 'quarter', 'year'];

export interface PeriodRange {
  period: BudgetPeriod;
  from: string;
  to: string;
  label: string;
  /** A short form for tight spots: "Dec", "Q3", "FY 26–27". */
  short: string;
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const pad = (n: number) => String(n).padStart(2, '0');

/** The first day of the month `n` months after the month of `day`. */
export const addMonths = (day: string, n: number) => {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7)) - 1 + n;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}-${pad(mm + 1)}-01`;
};

/** The last day of the month `day` is in. */
export const monthEnd = (day: string) => {
  const next = addMonths(day, 1);
  return new Date(Date.parse(`${next}T00:00:00Z`) - 86400000)
    .toISOString()
    .slice(0, 10);
};

/** 1 April of the financial year `day` is in. */
export const fyStart = (day: string) => {
  const y = Number(day.slice(0, 4));
  return Number(day.slice(5, 7)) >= 4 ? `${y}-04-01` : `${y - 1}-04-01`;
};

/** "FY 2026–27". */
export const fyLabel = (start: string) => {
  const y = Number(start.slice(0, 4));
  return `FY ${y}–${String(y + 1).slice(2)}`;
};

/** "Apr" for 2026-04-…; with year, "Apr 2026". */
export const monthName = (day: string, withYear = false) =>
  `${MONTHS[Number(day.slice(5, 7)) - 1]}${withYear ? ` ${day.slice(0, 4)}` : ''}`;

export const longMonthName = (day: string) =>
  `${LONG_MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;

/** The twelve months of a financial year, as their first days. */
export const fyMonths = (start: string) =>
  Array.from({ length: 12 }, (_, i) => addMonths(start, i));

/** The period of the given kind that `at` falls in. */
export function periodRange(period: BudgetPeriod, at: string): PeriodRange {
  if (period === 'month') {
    const from = `${at.slice(0, 7)}-01`;
    return {
      period,
      from,
      to: monthEnd(from),
      label: longMonthName(from),
      short: monthName(from),
    };
  }
  const start = fyStart(at);
  if (period === 'year') {
    const to = monthEnd(addMonths(start, 11));
    return {
      period,
      from: start,
      to,
      label: fyLabel(start),
      short: fyLabel(start).replace(/FY (\d\d)(\d\d)/, 'FY $2'),
    };
  }
  const monthIndex =
    (Number(at.slice(5, 7)) - 4 + 12) % 12; /* 0 = April … 11 = March */
  const q = Math.floor(monthIndex / 3);
  const from = addMonths(start, q * 3);
  const to = monthEnd(addMonths(from, 2));
  return {
    period,
    from,
    to,
    label: `Q${q + 1} · ${monthName(from)}–${monthName(to)} ${to.slice(0, 4)}`,
    short: `Q${q + 1}`,
  };
}

/** The same kind of period, `step` periods before or after. */
export function shiftPeriod(
  period: BudgetPeriod,
  at: string,
  step: number,
): PeriodRange {
  const { from } = periodRange(period, at);
  const months = period === 'month' ? 1 : period === 'quarter' ? 3 : 12;
  return periodRange(period, addMonths(from, step * months));
}

/** Days from one day to another, both counted. */
export const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86400000,
  ) + 1;
