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
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => move(-1)}
            className="flex size-8 items-center justify-center rounded-full text-neutral-400 hover:bg-white/[0.06] hover:text-white auto-light:text-neutral-500 auto-light:hover:bg-black/[0.05] auto-light:hover:text-neutral-950"
          >
            <span className="material-symbols-outlined text-[20px]">
              chevron_left
            </span>
          </button>
          <p className="text-[14px] font-medium text-white auto-light:text-neutral-950">
            {MONTHS[ym.m - 1]} {ym.y}
          </p>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => move(1)}
            className="flex size-8 items-center justify-center rounded-full text-neutral-400 hover:bg-white/[0.06] hover:text-white auto-light:text-neutral-500 auto-light:hover:bg-black/[0.05] auto-light:hover:text-neutral-950"
          >
            <span className="material-symbols-outlined text-[20px]">
              chevron_right
            </span>
          </button>
        </div>
        <div className="mt-2 grid grid-cols-7 gap-1 text-center">
          {HEAD.map((h) => (
            <p
              key={h}
              className="pb-1 text-[10px] font-medium uppercase tracking-[0.14em] text-neutral-500"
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
                  'relative h-10 rounded-lg text-[13px] font-medium tabular-nums transition-colors active:scale-95 sm:h-11',
                  weekend
                    ? 'bg-white/[0.02] text-neutral-500 hover:bg-white/[0.06] auto-light:bg-black/[0.02] auto-light:hover:bg-black/[0.05]'
                    : 'bg-white/[0.06] text-neutral-200 hover:bg-white/[0.1] auto-light:bg-black/[0.05] auto-light:text-neutral-800 auto-light:hover:bg-black/[0.08]',
                  holiday &&
                    'cursor-default bg-amber-400/15 text-amber-300 hover:bg-amber-400/15 auto-light:bg-amber-100 auto-light:text-amber-800 auto-light:hover:bg-amber-100',
                  off === 1 &&
                    'bg-rose-500 text-white hover:bg-rose-500 auto-light:bg-rose-500 auto-light:text-white auto-light:hover:bg-rose-500',
                  off === 0.5 &&
                    'bg-[linear-gradient(135deg,theme(colors.rose.500)_50%,transparent_50%)] text-white auto-light:text-neutral-950',
                  isWorked &&
                    'bg-emerald-500 text-white hover:bg-emerald-500 auto-light:bg-emerald-500 auto-light:text-white auto-light:hover:bg-emerald-500',
                )}
              >
                {d}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-neutral-500">
          <span className="flex items-center gap-1.5">
            <i className="size-2.5 rounded-sm bg-rose-500" /> Leave
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-2.5 rounded-sm bg-[linear-gradient(135deg,theme(colors.rose.500)_50%,theme(colors.neutral.500)_50%)]" />
            Half day
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-2.5 rounded-sm bg-emerald-500" /> Weekend worked
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-2.5 rounded-sm bg-amber-400" /> Holiday
          </span>
        </div>
      </div>

      <div
        aria-live="polite"
        className="flex items-start gap-4 rounded-xl bg-white/[0.04] p-4 ring-1 ring-inset ring-white/[0.06] auto-light:bg-neutral-50 auto-light:ring-black/[0.06]"
      >
        <div className="shrink-0 text-center">
          <p
            className={cn(
              'text-[36px] font-semibold tabular-nums leading-none',
              result.cut
                ? 'text-rose-400 auto-light:text-rose-600'
                : 'text-white auto-light:text-neutral-950',
            )}
          >
            {result.cut}
          </p>
          <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.14em] text-neutral-500">
            {result.cut === 1 ? 'day cut' : 'days cut'}
          </p>
        </div>
        <div className="min-w-0 text-[13px] leading-relaxed">
          <p className="text-neutral-200 auto-light:text-neutral-800">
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
          <p className="mt-1 text-[12px] text-neutral-500">
            {MONTHS[ym.m - 1]} has {result.workingDays} weekdays, so one day is
            1/{result.workingDays} of the month’s pay. Weekends in other months
            never count.
          </p>
        </div>
      </div>
    </div>
  );
};
