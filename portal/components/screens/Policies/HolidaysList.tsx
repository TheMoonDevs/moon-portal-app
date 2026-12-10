'use client';

import { useMemo, useState } from 'react';

import {
  defaultYear,
  type Holiday,
  holidaysByYear,
  isWeekend,
  nextHoliday,
  shortDate,
  weekdayName,
} from '@/lib/policies/leave';
import { cn } from '@/lib/utils';

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** The year's holidays: the next one lit up, past ones dimmed, by year. */
export const HolidaysList = ({ holidays }: { holidays: Holiday[] }) => {
  const today = localToday();
  const years = useMemo(() => holidaysByYear(holidays), [holidays]);
  const yearList = Array.from(years.keys());
  const [year, setYear] = useState(() => defaultYear(yearList, today));
  const list = years.get(year) ?? [];
  const next = nextHoliday(holidays, today);
  const weekdays = list.filter((h) => !isWeekend(h.date)).length;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        {yearList.length > 1 ? (
          <div
            role="tablist"
            aria-label="Year"
            className="flex rounded-full bg-black/[.05] p-1 dark:bg-white/[.07]"
          >
            {yearList.map((y) => (
              <button
                key={y}
                role="tab"
                type="button"
                aria-selected={y === year}
                onClick={() => setYear(y)}
                className={cn(
                  'rounded-full px-4 py-1.5 text-[13px] font-semibold text-black/55 dark:text-white/55',
                  y === year &&
                    'bg-white text-black shadow-sm dark:bg-white/15 dark:text-white',
                )}
              >
                {y}
              </button>
            ))}
          </div>
        ) : null}
        <p className="text-[13px] text-black/50 dark:text-white/50">
          {list.length} holiday{list.length === 1 ? '' : 's'}
          {list.length !== weekdays ? `, ${weekdays} on a weekday` : ''}
        </p>
      </div>

      {list.length ? (
        <ol className="mt-5 divide-y divide-black/[.06] overflow-hidden rounded-2xl bg-white ring-1 ring-black/[.06] dark:divide-white/[.06] dark:bg-white/[.04] dark:ring-white/10">
          {list.map((h) => {
            const past = h.date < today;
            const isNext = next?.date === h.date && next.name === h.name;
            return (
              <li
                key={`${h.date}-${h.name}`}
                className={cn(
                  'flex items-center gap-4 px-4 py-3.5 sm:px-5',
                  past && 'opacity-45',
                  isNext && 'bg-[#fff1ea] dark:bg-[#ff6a4a]/10',
                )}
              >
                <div className="w-14 shrink-0 text-center">
                  <p className="text-[22px] font-extrabold leading-none tracking-tight">
                    {shortDate(h.date).split(' ')[0]}
                  </p>
                  <p className="mt-0.5 font-[family-name:var(--pol-mono)] text-[10px] uppercase tracking-[0.12em] text-black/50 dark:text-white/50">
                    {shortDate(h.date).split(' ')[1]}
                  </p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">{h.name}</p>
                  <p className="text-[12px] text-black/50 dark:text-white/50">
                    {weekdayName(h.date)}
                    {isWeekend(h.date) ? ' · on a weekend' : ''}
                    {h.optional ? ' · optional' : ''}
                  </p>
                </div>
                {isNext ? (
                  <span className="rounded-full bg-[#d4513a] px-2.5 py-1 text-[11px] font-semibold text-white">
                    Next up
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-5 text-[14px] text-black/55 dark:text-white/55">
          No holidays are listed for {year} yet.
        </p>
      )}
    </div>
  );
};
