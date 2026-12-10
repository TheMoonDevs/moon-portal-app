'use client';

import { useMemo, useState } from 'react';

import {
  daysInMonth,
  type Holiday,
  isWeekend,
  leaveCut,
} from '@/lib/policies/leave';
import { cn } from '@/lib/utils';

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
const HEAD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const dayKey = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Try it: tap weekdays to take them off (again for a half day), tap a
 * Saturday or Sunday to work it, and see how many days get cut. Moving to
 * another month starts it fresh, which is the same-month rule.
 */
export const LeaveTryIt = ({ holidays }: { holidays: Holiday[] }) => {
  const now = new Date();
  const [ym, setYm] = useState({
    y: now.getFullYear(),
    m: now.getMonth() + 1,
  });
  const [leave, setLeave] = useState<Record<string, number>>({});
  const [worked, setWorked] = useState<string[]>([]);
  const holidaySet = useMemo(
    () => new Map(holidays.map((h) => [h.date, h.name])),
    [holidays],
  );

  const move = (by: number) => {
    const d = new Date(ym.y, ym.m - 1 + by, 1);
    setYm({ y: d.getFullYear(), m: d.getMonth() + 1 });
    setLeave({});
    setWorked([]);
  };

  const tap = (day: string) => {
    if (holidaySet.has(day)) return;
    if (isWeekend(day)) {
      setWorked((w) =>
        w.includes(day) ? w.filter((d) => d !== day) : [...w, day],
      );
      return;
    }
    setLeave((l) => {
      const next = { ...l };
      if (!next[day]) next[day] = 1;
      else if (next[day] === 1) next[day] = 0.5;
      else delete next[day];
      return next;
    });
  };

  const result = leaveCut({
    year: ym.y,
    month: ym.m,
    leave,
    weekendsWorked: worked,
  });
  const first = new Date(Date.UTC(ym.y, ym.m - 1, 1)).getUTCDay();
  const lead = (first + 6) % 7;
  const total = daysInMonth(ym.y, ym.m);
  const cells: (number | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: total }, (_, i) => i + 1),
  ];

  return (
    <div className="grid gap-6 rounded-[28px] bg-white p-5 ring-1 ring-black/[.06] dark:bg-white/[.04] dark:ring-white/10 sm:p-7 md:grid-cols-[minmax(0,1fr)_260px]">
      <div>
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => move(-1)}
            className="grid size-9 place-items-center rounded-full hover:bg-black/[.05] dark:hover:bg-white/[.08]"
          >
            <span className="material-symbols-outlined">chevron_left</span>
          </button>
          <p className="text-[15px] font-bold">
            {MONTHS[ym.m - 1]} {ym.y}
          </p>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => move(1)}
            className="grid size-9 place-items-center rounded-full hover:bg-black/[.05] dark:hover:bg-white/[.08]"
          >
            <span className="material-symbols-outlined">chevron_right</span>
          </button>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
          {HEAD.map((h) => (
            <p
              key={h}
              className="pb-1 font-[family-name:var(--pol-mono)] text-[10px] uppercase tracking-widest text-black/45 dark:text-white/45"
            >
              {h}
            </p>
          ))}
          {cells.map((d, i) => {
            if (!d) return <span key={`e${i}`} />;
            const day = dayKey(ym.y, ym.m, d);
            const weekend = isWeekend(day);
            const holiday = holidaySet.get(day);
            const off = leave[day];
            const isWorked = worked.includes(day);
            return (
              <button
                key={day}
                type="button"
                disabled={!!holiday}
                title={
                  holiday
                    ? `${holiday} (holiday)`
                    : weekend
                      ? 'Tap to work this day'
                      : 'Tap to take it off, again for a half day'
                }
                aria-pressed={!!off || isWorked}
                onClick={() => tap(day)}
                className={cn(
                  'relative aspect-square rounded-xl text-[14px] font-semibold transition-all active:scale-95',
                  weekend
                    ? 'bg-black/[.03] text-black/45 hover:bg-black/[.07] dark:bg-white/[.03] dark:text-white/45'
                    : 'bg-black/[.06] hover:bg-black/[.1] dark:bg-white/[.07] dark:hover:bg-white/[.12]',
                  holiday &&
                    'cursor-default bg-[#ffe9b8] text-[#7a5200] hover:bg-[#ffe9b8] dark:bg-[#ffc94d]/20 dark:text-[#ffd77a]',
                  off === 1 && 'bg-[#e4573d] text-white hover:bg-[#d24a31]',
                  off === 0.5 &&
                    'bg-[linear-gradient(135deg,#e4573d_50%,rgba(0,0,0,.06)_50%)] text-white',
                  isWorked && 'bg-[#2c9a63] text-white hover:bg-[#258555]',
                )}
              >
                {d}
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-black/55 dark:text-white/55">
          <span className="flex items-center gap-1.5">
            <i className="size-3 rounded bg-[#e4573d]" /> Leave
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-3 rounded bg-[linear-gradient(135deg,#e4573d_50%,#ddd_50%)]" />{' '}
            Half day
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-3 rounded bg-[#2c9a63]" /> Weekend worked
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-3 rounded bg-[#ffe9b8]" /> Holiday
          </span>
        </div>
      </div>

      <div
        aria-live="polite"
        className="flex flex-col justify-between rounded-2xl bg-[#1b1820] p-5 text-white dark:bg-black/40"
      >
        <div>
          <p className="font-[family-name:var(--pol-mono)] text-[10px] uppercase tracking-[0.14em] text-white/50">
            Days cut this month
          </p>
          <p className="mt-2 text-[64px] font-extrabold leading-none tracking-tight">
            {result.cut}
          </p>
          <p className="mt-3 text-[13px] leading-relaxed text-white/70">
            {result.leave || result.weekends ? (
              <>
                {plural(result.leave, 'day')} off,{' '}
                {plural(result.weekends, 'weekend day')} worked.{' '}
                {result.spare
                  ? `${plural(result.spare, 'weekend day')} cancelled nothing.`
                  : result.cut
                    ? `Work ${plural(result.cut, 'more weekend day')} in ${MONTHS[ym.m - 1]} to cancel the rest.`
                    : 'Nothing is cut.'}
              </>
            ) : (
              'Tap a weekday to take it off, or a Saturday or Sunday to work it.'
            )}
          </p>
        </div>
        <p className="mt-5 border-t border-white/10 pt-4 text-[12px] leading-relaxed text-white/55">
          {MONTHS[ym.m - 1]} has {result.workingDays} weekdays, so one day is 1/
          {result.workingDays} of the month’s pay. Weekends in other months
          never count.
        </p>
      </div>
    </div>
  );
};
