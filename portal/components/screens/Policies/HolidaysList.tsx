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
            className="flex h-9 items-center gap-0.5 rounded-full bg-white/[0.04] p-1 ring-1 ring-inset ring-white/[0.06] auto-light:bg-black/[0.035] auto-light:ring-black/[0.05]"
          >
            {yearList.map((y) => (
              <button
                key={y}
                role="tab"
                type="button"
                aria-selected={y === year}
                onClick={() => setYear(y)}
                className={cn(
                  'flex h-7 items-center rounded-full px-3 text-xs font-medium tabular-nums transition-colors',
                  y === year
                    ? 'bg-white text-neutral-950 shadow-sm auto-light:bg-neutral-900 auto-light:text-white'
                    : 'text-neutral-400 hover:text-white auto-light:text-neutral-600 auto-light:hover:text-neutral-950',
                )}
              >
                {y}
              </button>
            ))}
          </div>
        ) : null}
        <p className="text-[12px] text-neutral-500">
          {list.length} holiday{list.length === 1 ? '' : 's'}
          {list.length !== weekdays ? `, ${weekdays} on a weekday` : ''}
        </p>
      </div>

      {list.length ? (
        <ol className="-mx-2 mt-3">
          {list.map((h) => {
            const past = h.date < today;
            const isNext = next?.date === h.date && next.name === h.name;
            return (
              <li
                key={`${h.date}-${h.name}`}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-2 py-2',
                  past && 'opacity-40',
                  isNext &&
                    'bg-amber-400/10 ring-1 ring-inset ring-amber-400/20 auto-light:bg-amber-50 auto-light:ring-amber-200',
                )}
              >
                <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/[0.05] text-center auto-light:bg-black/[0.04]">
                  <div>
                    <p className="text-[16px] font-semibold tabular-nums leading-none text-white auto-light:text-neutral-950">
                      {shortDate(h.date).split(' ')[0]}
                    </p>
                    <p className="mt-0.5 text-[9px] font-medium uppercase tracking-[0.14em] text-neutral-500">
                      {shortDate(h.date).split(' ')[1]}
                    </p>
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium text-white auto-light:text-neutral-950">
                    {h.name}
                  </p>
                  <p className="text-[12px] text-neutral-500">
                    {weekdayName(h.date)}
                    {isWeekend(h.date) ? ' · on a weekend' : ''}
                    {h.optional ? ' · optional' : ''}
                  </p>
                </div>
                {isNext ? (
                  <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-medium text-neutral-950">
                    Next up
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-4 text-[13px] text-neutral-500">
          No holidays are listed for {year} yet.
        </p>
      )}
    </div>
  );
};
