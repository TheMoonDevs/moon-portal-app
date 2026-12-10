/**
 * The Holiday & leave policy: the default every company starts with on
 * /policies/leave, in its PDF and calendar file. A company's owners can edit
 * their own copy (rules and holidays); a company that never edited it shows
 * this. Never put a company name in here: every company shares it.
 */

export interface Holiday {
  /** YYYY-MM-DD */
  date: string;
  name: string;
  /** A holiday people may take or skip. */
  optional?: boolean;
}

export interface LeaveRule {
  title: string;
  body: string;
}

export interface LeavePolicy {
  /** The policy in a few lines, shown first. */
  inShort: string;
  rules: LeaveRule[];
  /** A worked example under the rules. */
  example: string;
  holidays: Holiday[];
}

export const DEFAULT_LEAVE: LeavePolicy = {
  inShort:
    'There is no paid leave. You can take leave whenever you need it, and each day off is cut from your pay. You can earn a day back by working a Saturday or Sunday in the same month.',
  rules: [
    {
      title: 'No paid leave.',
      body: 'There are no paid sick, casual or earned leave days.',
    },
    {
      title: 'You can still take leave.',
      body: 'Life happens. Tell your lead and mark it in the portal as early as you can: a day before for planned leave, the same morning if you are unwell.',
    },
    {
      title: 'Each day off is cut from pay.',
      body: "One day's pay is your monthly pay divided by the Monday to Friday working days in that month. A half day cuts half.",
    },
    {
      title: 'Make it up on a weekend.',
      body: 'Each full Saturday or Sunday you work cancels the cut for one day of leave.',
    },
    {
      title: 'Same month only.',
      body: "Weekend days count only against leave in the same calendar month. They can't be saved for next month or later, and they can't make up for a month that has passed.",
    },
    {
      title: 'Weekend work counts when it is logged.',
      body: 'A weekend day counts when your work that day is logged in the portal as a full day.',
    },
    {
      title: 'Extra weekend days are not paid extra.',
      body: 'Weekend days beyond your leave that month cancel nothing and add nothing.',
    },
    {
      title: 'Holidays are days off for everyone.',
      body: 'They are not cut from pay. A holiday that falls on a weekend is not moved to a weekday.',
    },
    {
      title: 'The holiday list can change.',
      body: 'The company may add, move, rename or remove holidays during the year, and this page always shows the current list. Look over the year’s holidays in January so you can plan ahead; the portal reminds everyone then, and new joiners in their first month.',
    },
  ],
  example:
    'In March you take Tuesday, Wednesday and Thursday off, and you work two Saturdays in March. One day is cut. A Saturday you work in April does not count for March.',
  holidays: [
    { date: '2026-12-25', name: 'Christmas' },
    { date: '2026-12-31', name: 'New Year’s Eve' },
    { date: '2027-01-01', name: 'New Year’s Day' },
    { date: '2027-01-15', name: 'Makar Sankranti / Pongal' },
    { date: '2027-01-26', name: 'Republic Day' },
    { date: '2027-03-23', name: 'Holi' },
    { date: '2027-04-07', name: 'Ugadi / Gudi Padwa' },
    { date: '2027-08-15', name: 'Independence Day' },
    { date: '2027-08-25', name: 'Janmashtami' },
    { date: '2027-09-04', name: 'Ganesh Chaturthi' },
    { date: '2027-10-02', name: 'Gandhi Jayanti' },
    { date: '2027-10-09', name: 'Dussehra' },
    { date: '2027-10-29', name: 'Diwali' },
    { date: '2027-12-25', name: 'Christmas' },
    { date: '2027-12-31', name: 'New Year’s Eve' },
  ],
};

/* ------------------------------ dates, plainly ----------------------------- */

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
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const parts = (day: string) =>
  day.split('-').map(Number) as [number, number, number];

/** 0 Sunday to 6 Saturday, for a YYYY-MM-DD day (no time zones involved). */
export const weekdayOf = (day: string) => {
  const [y, m, d] = parts(day);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

export const isWeekend = (day: string) => {
  const w = weekdayOf(day);
  return w === 0 || w === 6;
};

/** "Fri" */
export const weekdayName = (day: string) => WEEKDAYS[weekdayOf(day)];

/** "15 Jan" */
export const shortDate = (day: string) => {
  const [, m, d] = parts(day);
  return `${d} ${MONTHS[m - 1]}`;
};

/** "15 Jan 2027" */
export const longDate = (day: string) => `${shortDate(day)} ${day.slice(0, 4)}`;

export const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The Monday to Friday days in a month (month 1 to 12). */
export const workingDaysIn = (year: number, month: number) => {
  let n = 0;
  for (let d = 1; d <= daysInMonth(year, month); d++) {
    const w = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
};

/** Holidays sorted by date, grouped by year. */
export function holidaysByYear(holidays: Holiday[]) {
  const years = new Map<number, Holiday[]>();
  for (const h of [...holidays].sort((a, b) => a.date.localeCompare(b.date))) {
    const y = Number(h.date.slice(0, 4));
    years.set(y, [...(years.get(y) ?? []), h]);
  }
  return years;
}

/** The year to show first: this year if it has holidays, else the nearest. */
export function defaultYear(years: number[], today: string) {
  const now = Number(today.slice(0, 4));
  if (!years.length || years.includes(now)) return now;
  return [...years].sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
}

/** The next holiday from today on, or null. */
export const nextHoliday = (holidays: Holiday[], today: string) =>
  [...holidays]
    .sort((a, b) => a.date.localeCompare(b.date))
    .find((h) => h.date >= today) ?? null;

/* ------------------------------- the cut ---------------------------------- */

export interface CutResult {
  /** Days of leave in the month (half days count 0.5). */
  leave: number;
  /** Weekend days worked in the month. */
  weekends: number;
  /** Days cut from pay after weekends cancel leave. */
  cut: number;
  /** Weekend days that cancelled nothing. */
  spare: number;
  /** Monday to Friday days in the month: a day is 1/this of monthly pay. */
  workingDays: number;
}

/**
 * The same-month rule: each weekend day worked cancels one day of leave in
 * the same month; what is left is cut. Days from other months are ignored.
 */
export function leaveCut(input: {
  year: number;
  month: number;
  /** Weekday dates off, with 1 for a full day or 0.5 for a half. */
  leave: Record<string, number>;
  /** Weekend dates worked. */
  weekendsWorked: string[];
}): CutResult {
  const prefix = `${input.year}-${String(input.month).padStart(2, '0')}-`;
  const leave = Object.entries(input.leave)
    .filter(([day]) => day.startsWith(prefix) && !isWeekend(day))
    .reduce((sum, [, v]) => sum + (v >= 1 ? 1 : v > 0 ? 0.5 : 0), 0);
  const weekends = new Set(
    input.weekendsWorked.filter((d) => d.startsWith(prefix) && isWeekend(d)),
  ).size;
  const cut = Math.max(0, leave - weekends);
  return {
    leave,
    weekends,
    cut,
    // A weekend day cancels at most one day, so a half day uses a whole one.
    spare: Math.max(0, weekends - Math.ceil(leave)),
    workingDays: workingDaysIn(input.year, input.month),
  };
}
