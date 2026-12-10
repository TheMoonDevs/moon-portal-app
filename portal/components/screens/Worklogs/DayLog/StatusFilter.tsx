'use client';

import { useEffect, useState } from 'react';

import { cn } from '@/lib/utils';

import type { TaskRowStatus } from './sheetParts';
import { movedOn, rowStatus, StatusIcon } from './sheetParts';
import type { DayPoint, DayTask } from './useDay';

/*
 * The worklog's status toggles, at the right end of the Default / Plan bar:
 * Paused, Done and Failed, each an icon that is on (its tasks show) or off
 * (they are hidden from the lists below). All are on until the person turns
 * one off, and the choice is kept on this device.
 */

export type ShownStatus = 'paused' | 'done' | 'failed';

const STATUSES: { value: ShownStatus; label: string }[] = [
  { value: 'paused', label: 'Paused' },
  { value: 'done', label: 'Done' },
  { value: 'failed', label: 'Failed' },
];

const KEY = 'worklogs.status.hidden';

/** Which of the three a task is, as its row shows it; null for the rest. */
export function shownStatusOf(
  task: DayTask,
  points: DayPoint[],
  date: string,
  today: string | null,
): ShownStatus | null {
  // A new line, or a task that moved on from this day: always shown.
  if (task.draft || movedOn(task, date, today)) return null;
  const status: TaskRowStatus = rowStatus(task, points, date);
  if (status === 'paused' || status === 'done') return status;
  // Not done is the old name for failed; its points still say so.
  if (status === 'failed' || status === 'not_done') return 'failed';
  return null;
}

/** The statuses turned off, kept on the device. */
export function useHiddenStatuses() {
  const [hidden, setHidden] = useState<ShownStatus[]>([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      if (Array.isArray(saved))
        setHidden(
          saved.filter((s): s is ShownStatus =>
            STATUSES.some((x) => x.value === s),
          ),
        );
    } catch {
      // Storage can be blocked; the choice then lasts for this visit.
    }
  }, []);
  const toggle = (status: ShownStatus) =>
    setHidden((current) => {
      const next = current.includes(status)
        ? current.filter((s) => s !== status)
        : [...current, status];
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Storage can be blocked; the choice then lasts for this visit.
      }
      return next;
    });
  return { hidden, toggle };
}

export const StatusFilter = ({
  hidden,
  onToggle,
  counts,
}: {
  hidden: ShownStatus[];
  onToggle: (status: ShownStatus) => void;
  /** How many of the day's tasks (in the picked tab) are in each. */
  counts: Record<ShownStatus, number>;
}) => (
  <div
    role="group"
    aria-label="Show tasks by status"
    className="inline-flex items-center gap-0.5 rounded-lg border border-white/[0.07] bg-white/[0.03] p-0.5 auto-light:border-black/10 auto-light:bg-black/[0.03]"
  >
    {STATUSES.map((s) => {
      const on = !hidden.includes(s.value);
      const n = counts[s.value];
      return (
        <button
          key={s.value}
          type="button"
          aria-pressed={on}
          aria-label={`${s.label} tasks`}
          title={`${s.label}: ${n} task${n === 1 ? '' : 's'}, ${
            on ? 'shown. Click to hide them.' : 'hidden. Click to show them.'
          }`}
          onClick={() => onToggle(s.value)}
          className={cn(
            'flex h-7 w-8 items-center justify-center rounded-md transition-colors',
            on
              ? 'bg-white/[0.12] auto-light:bg-white auto-light:shadow-sm'
              : 'opacity-40 grayscale hover:opacity-70',
          )}
        >
          <StatusIcon status={s.value} className="text-[17px]" />
        </button>
      );
    })}
  </div>
);
