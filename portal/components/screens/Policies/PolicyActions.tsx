'use client';

import { useState } from 'react';

import { btnGhost, btnPrimary } from './ui';

/** Download PDF, other links, and Share (the phone's share sheet, or copy the link). */
export const PolicyActions = ({
  pdf,
  title,
  extra,
}: {
  pdf?: string;
  title: string;
  extra?: { label: string; icon: string; href: string }[];
}) => {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.href.split(/[?#]/)[0];
    if (navigator.share) {
      await navigator.share({ title, url }).catch(() => null);
      return;
    }
    await navigator.clipboard?.writeText(url).catch(() => null);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };
  return (
    <>
      {pdf ? (
        <a href={pdf} className={btnPrimary}>
          <span className="material-symbols-outlined text-[17px]">
            download
          </span>
          Download PDF
        </a>
      ) : null}
      {extra?.map((e) => (
        <a key={e.href} href={e.href} className={btnGhost}>
          <span className="material-symbols-outlined text-[17px]">
            {e.icon}
          </span>
          {e.label}
        </a>
      ))}
      <button type="button" onClick={() => void share()} className={btnGhost}>
        <span className="material-symbols-outlined text-[17px]">
          {copied ? 'check' : 'ios_share'}
        </span>
        {copied ? 'Link copied' : 'Share'}
      </button>
    </>
  );
};
