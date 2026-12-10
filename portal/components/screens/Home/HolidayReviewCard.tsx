'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import type { User } from '@/models/users';

const DAY = 24 * 60 * 60 * 1000;

/**
 * "Look over the holidays": shown in January for the new year, and in a
 * person's first month, until they open the holidays or close the card.
 * The same reminder comes as a notification (lib/policies/reminders.ts).
 */
export const HolidayReviewCard = ({ user }: { user: User }) => {
  const [key, setKey] = useState<string | null>(null);

  useEffect(() => {
    const now = new Date();
    const created = new Date(String(user.createdAt ?? ''));
    const newJoiner =
      !Number.isNaN(created.getTime()) &&
      now.getTime() - created.getTime() < 30 * DAY;
    const k =
      now.getMonth() === 0
        ? `portal:holidays-seen:${now.getFullYear()}`
        : newJoiner
          ? 'portal:holidays-seen:joined'
          : null;
    try {
      if (k && !window.localStorage.getItem(k)) setKey(k);
    } catch {
      // No storage: skip the card.
    }
  }, [user.createdAt]);

  if (!key) return null;
  const done = () => {
    try {
      window.localStorage.setItem(key, '1');
    } catch {
      // ignore
    }
    setKey(null);
  };
  const january = key !== 'portal:holidays-seen:joined';
  return (
    <div className="mx-2 mt-3 flex items-center gap-3 rounded-[1.15em] bg-[#1b1820] p-4 text-white">
      <span className="material-symbols-outlined text-[26px] text-[#ff9b7f]">
        event_available
      </span>
      <Link
        href="/policies/mine?page=leave#holidays"
        onClick={done}
        className="min-w-0 flex-1"
      >
        <p className="text-[14px] font-bold">
          {january
            ? `The ${new Date().getFullYear()} holidays are up`
            : 'Take a look at the holidays'}
        </p>
        <p className="text-[12px] text-white/65">
          Look over the year’s holidays and the leave policy, and plan ahead.
        </p>
      </Link>
      <button
        type="button"
        onClick={done}
        aria-label="Close"
        className="grid size-8 place-items-center rounded-full hover:bg-white/10"
      >
        <span className="material-symbols-outlined text-[18px]">close</span>
      </button>
    </div>
  );
};
