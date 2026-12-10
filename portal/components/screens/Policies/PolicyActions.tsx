'use client';

import { useState } from 'react';

import { cn } from '@/lib/utils';

const BTN =
  'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold transition-colors';

/** Download PDF, Share (the phone's share sheet, or copy the link). */
export const PolicyActions = ({
  pdf,
  title,
  extra,
  dark = false,
}: {
  pdf: string;
  title: string;
  extra?: { label: string; icon: string; href: string }[];
  dark?: boolean;
}) => {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.href.split('?')[0];
    if (navigator.share) {
      await navigator.share({ title, url }).catch(() => null);
      return;
    }
    await navigator.clipboard?.writeText(url).catch(() => null);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };
  const ghost = dark
    ? 'border border-white/20 text-white hover:bg-white/10'
    : 'border border-black/10 hover:bg-black/[.05] dark:border-white/15 dark:hover:bg-white/[.07]';
  return (
    <div className="flex flex-wrap gap-2">
      <a
        href={pdf}
        className={cn(
          BTN,
          dark
            ? 'bg-white text-[#15121b] hover:bg-white/90'
            : 'bg-[#1b1820] text-white hover:bg-black dark:bg-white dark:text-[#15121b] dark:hover:bg-white/90',
        )}
      >
        <span className="material-symbols-outlined text-[17px]">download</span>
        Download PDF
      </a>
      {extra?.map((e) => (
        <a key={e.href} href={e.href} className={cn(BTN, ghost)}>
          <span className="material-symbols-outlined text-[17px]">
            {e.icon}
          </span>
          {e.label}
        </a>
      ))}
      <button
        type="button"
        onClick={() => void share()}
        className={cn(BTN, ghost)}
      >
        <span className="material-symbols-outlined text-[17px]">
          {copied ? 'check' : 'ios_share'}
        </span>
        {copied ? 'Link copied' : 'Share'}
      </button>
    </div>
  );
};
