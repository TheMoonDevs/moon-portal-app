/*
 * Pay dates and amounts, worked out from someone's pay set-up. Pure
 * functions on YYYY-MM-DD days (India time), safe in the browser.
 *
 * The rules (Subhakar, 5 Dec 2026):
 *   - Monthly pay is paid on the 1st (or another day picked per person) for
 *     the month just ended: the 1 January payment is for December.
 *   - A pay date on a Saturday or Sunday moves to the Monday after. Only
 *     weekends move it, not bank holidays.
 *   - Weekly and 2-weekly pay is paid on Mondays, for the week(s) just ended.
 *   - Other payments (trial pay now; claims and one-offs later) are only
 *     paid on Mondays: the first Monday on or after the day they were
 *     approved.
 *   - Part periods (joining or leaving mid-month) pay for the working days
 *     worked, Monday to Friday, the same rule as an ended trial's pay. A raise
 *     part-way through a period counts each working day at its own rate.
 */

import type { PayCycle, PayRate, PaySetup } from './types';

const DAY_MS = 86400000;

/** Today as YYYY-MM-DD in India, where the team works. */
export const todayIst = () =>
  new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);

export const isDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS)
    .toISOString()
    .slice(0, 10);

/** 0 = Sunday … 6 = Saturday. */
export const weekday = (day: string) =>
  new Date(`${day}T00:00:00Z`).getUTCDay();

const isWorkingDay = (day: string) => {
  const w = weekday(day);
  return w !== 0 && w !== 6;
};

/** A Saturday or Sunday moves to the Monday after; other days stay. */
export const moveOffWeekend = (day: string) => {
  const w = weekday(day);
  if (w === 6) return addDays(day, 2);
  if (w === 0) return addDays(day, 1);
  return day;
};

/** The first Monday on or after the day. */
export const mondayOnOrAfter = (day: string) => {
  const w = weekday(day);
  return addDays(day, w === 1 ? 0 : (8 - w) % 7);
};

/** Working days (Monday to Friday) from one day to another, both counted. */
export function workingDays(from: string, to: string) {
  let count = 0;
  for (let day = from; day <= to; day = addDays(day, 1))
    if (isWorkingDay(day)) count++;
  return count;
}

const pad = (n: number) => String(n).padStart(2, '0');

const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The day `d` of a month (month 1-12, may run past 12 or below 1). */
const dayOfMonth = (year: number, month: number, d: number) => {
  const date = new Date(Date.UTC(year, month - 1, 1));
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  return `${y}-${pad(m)}-${pad(Math.min(d, daysInMonth(y, m)))}`;
};

/** One pay period and its pay date. */
export interface PayPeriod {
  start: string;
  end: string;
  /** The pay date before weekends move it. */
  payOn: string;
  /** The day it is paid. */
  dueOn: string;
}

/** Monthly pay on `payDay`: the month-long period that ends the day before. */
const monthlyPeriod = (year: number, month: number, payDay: number) => {
  const payOn = dayOfMonth(year, month, payDay);
  return {
    start: dayOfMonth(year, month - 1, payDay),
    end: addDays(payOn, -1),
    payOn,
    dueOn: moveOffWeekend(payOn),
  };
};

/**
 * Pay periods whose pay date (after the weekend move) falls between `from`
 * and `to`, for a set-up's whole paid span. Oldest first.
 */
export function periodsBetween(
  setup: Pick<PaySetup, 'cycle' | 'payDay' | 'startDate' | 'endDate'>,
  from: string,
  to: string,
): PayPeriod[] {
  const out: PayPeriod[] = [];
  const overlaps = (p: PayPeriod) =>
    p.end >= setup.startDate && (!setup.endDate || p.start <= setup.endDate);

  if (setup.cycle === 'MONTHLY') {
    const payDay = clampPayDay(setup.payDay);
    // Start a month early: a pay date can move a few days past month end.
    const [y, m] = from.split('-').map(Number);
    for (let i = -1; ; i++) {
      const p = monthlyPeriod(y, m + i, payDay);
      if (p.payOn > to) break;
      if (p.dueOn >= from && p.dueOn <= to && overlaps(p)) out.push(p);
    }
    return out;
  }

  const span = setup.cycle === 'WEEKLY' ? 7 : 14;
  // 2-weekly pay dates count in fortnights from the first Monday they work.
  const anchor = mondayOnOrAfter(setup.startDate);
  let monday = mondayOnOrAfter(from);
  if (span === 14) {
    const weeks = Math.round(
      (Date.parse(monday) - Date.parse(anchor)) / DAY_MS / 7,
    );
    if (Math.abs(weeks) % 2 === 1) monday = addDays(monday, 7);
  }
  for (; monday <= to; monday = addDays(monday, span)) {
    const p = {
      start: addDays(monday, -span),
      end: addDays(monday, -1),
      payOn: monday,
      dueOn: monday,
    };
    if (overlaps(p)) out.push(p);
  }
  return out;
}

/** The next pay date on or after `today`, if they have one. */
export function nextPeriod(
  setup: Pick<PaySetup, 'cycle' | 'payDay' | 'startDate' | 'endDate'>,
  today: string,
): PayPeriod | null {
  return periodsBetween(setup, today, addDays(today, 70))[0] ?? null;
}

export const clampPayDay = (value: unknown) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(28, Math.max(1, n)) : 1;
};

/** The rate in effect on a day: the last one that started on or before it. */
export function rateOn(rates: PayRate[], day: string): number {
  let amount = rates[0]?.amount ?? 0;
  for (const r of rates) if (r.from <= day) amount = r.amount;
  return amount;
}

export interface PeriodPay {
  amount: number;
  /** Working days in the period. */
  periodDays: number;
  /** Working days they were paid for. */
  workedDays: number;
  /** Whether the rate changed part-way through. */
  rateChanged: boolean;
  /** "for 12 of 22 working days", or null for a plain full period. */
  note: string | null;
}

/**
 * What a period pays: each working day they were with the company counts
 * at its own rate, out of the working days in the period. A full period at
 * one rate pays exactly that rate.
 */
export function payForPeriod(
  setup: Pick<PaySetup, 'startDate' | 'endDate' | 'rates'>,
  period: Pick<PayPeriod, 'start' | 'end'>,
): PeriodPay {
  const periodDays = workingDays(period.start, period.end);
  const from = setup.startDate > period.start ? setup.startDate : period.start;
  const to =
    setup.endDate && setup.endDate < period.end ? setup.endDate : period.end;
  let sum = 0;
  let workedDays = 0;
  const seen = new Set<number>();
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (!isWorkingDay(day)) continue;
    const rate = rateOn(setup.rates, day);
    seen.add(rate);
    sum += rate;
    workedDays++;
  }
  const amount = periodDays ? Math.round(sum / periodDays) : 0;
  const rateChanged = seen.size > 1;
  const parts: string[] = [];
  if (workedDays < periodDays)
    parts.push(
      `for ${workedDays} of ${periodDays} working ${periodDays === 1 ? 'day' : 'days'}`,
    );
  if (rateChanged) parts.push('new pay part-way through');
  return {
    amount,
    periodDays,
    workedDays,
    rateChanged,
    note: parts.length ? parts.join(', ') : null,
  };
}

const MONTHS = [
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

/** "1 Dec", "1 Dec 2026". */
export const shortDay = (day: string, withYear = false) => {
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1].slice(0, 3)}${withYear ? ` ${y}` : ''}`;
};

/** "Fri, 1 Jan 2027". */
export const longDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** "December 2026 pay" for a calendar month, else "Pay for 15 Nov – 14 Dec". */
export function periodLabel(
  cycle: PayCycle,
  period: Pick<PayPeriod, 'start' | 'end'>,
) {
  const [y, m, d] = period.start.split('-').map(Number);
  if (cycle === 'MONTHLY' && d === 1) return `${MONTHS[m - 1]} ${y} pay`;
  if (cycle === 'WEEKLY')
    return `Pay for the week of ${shortDay(period.start)}`;
  return `Pay for ${shortDay(period.start)} – ${shortDay(period.end)}`;
}

/** "Today", "Tomorrow", "In 5 days", "3 days late". */
export function dueWords(dueOn: string, today: string) {
  const days = Math.round((Date.parse(dueOn) - Date.parse(today)) / DAY_MS);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days > 1) return `In ${days} days`;
  if (days === -1) return '1 day late';
  return `${-days} days late`;
}

/** "paid on the 1st", "paid on the 15th", "paid on Mondays". */
export function payDayWords(cycle: PayCycle, payDay: number) {
  if (cycle !== 'MONTHLY') return 'paid on Mondays';
  const n = clampPayDay(payDay);
  const suffix =
    n % 10 === 1 && n !== 11
      ? 'st'
      : n % 10 === 2 && n !== 12
        ? 'nd'
        : n % 10 === 3 && n !== 13
          ? 'rd'
          : 'th';
  return `paid on the ${n}${suffix}`;
}
