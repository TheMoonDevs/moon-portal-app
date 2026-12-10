import Link from 'next/link';

import type { PolicyKind } from '@/lib/policies/info';
import {
  HOLIDAYS_PAGE,
  pdfHref,
  policiesBase,
  POLICY_INFO,
} from '@/lib/policies/info';
import {
  longDate,
  nextHoliday,
  shortDate,
  weekdayName,
} from '@/lib/policies/leave';
import type { PrinciplesDoc } from '@/lib/policies/principles';
import type { PoliciesPageData } from '@/lib/policies/server';
import { cn } from '@/lib/utils';

import { PoliciesShell } from './PoliciesShell';
import { btnGhost, btnPrimary, card, h2, muted } from './ui';

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Minutes to read a policy, at about 220 words a minute. */
export function readingMinutes(
  kind: PolicyKind,
  data: PoliciesPageData['policies'],
) {
  let n = 0;
  if (kind === 'leave') {
    const l = data.leave.content;
    n =
      words(l.inShort) +
      words(l.example) +
      l.rules.reduce((s, r) => s + words(r.title) + words(r.body), 0) +
      l.holidays.length * 4;
  } else {
    const p: PrinciplesDoc = data.principles.content;
    n =
      words(
        p.intro.title + ' ' + p.intro.body + ' ' + p.intro.dreams.join(' '),
      ) +
      words(p.how.title + ' ' + p.how.body) +
      p.principles.reduce(
        (s, x) =>
          s +
          words(
            [
              x.title,
              x.short,
              x.body,
              x.ask,
              ...(x.looksLike ?? []),
              ...(x.notThis ?? []),
              ...(x.strike ?? []),
            ].join(' '),
          ),
        0,
      );
  }
  return Math.max(1, Math.round(n / 220));
}

const today = () => new Date().toISOString().slice(0, 10);

/** /policies and /policies/<company>: one card for each page. */
export const PoliciesHub = ({ data }: { data: PoliciesPageData }) => {
  const base = policiesBase(data.company);
  const leave = data.policies.leave;
  const next = leave.hidden
    ? null
    : nextHoliday(leave.content.holidays, today());
  const cards = [
    ...(leave.hidden
      ? []
      : [
          {
            key: 'leave',
            ...POLICY_INFO.leave,
            meta: `${readingMinutes('leave', data.policies)} min read · Updated ${longDate(leave.updated)}`,
            pdf: pdfHref(data.company, 'leave'),
          },
          {
            key: 'holidays',
            ...HOLIDAYS_PAGE,
            meta: `${leave.content.holidays.length} holidays listed`,
            pdf: null,
          },
        ]),
    ...(data.policies.principles.hidden
      ? []
      : [
          {
            key: 'principles',
            ...POLICY_INFO.principles,
            meta: `${readingMinutes('principles', data.policies)} min read · Updated ${longDate(data.policies.principles.updated)}`,
            pdf: pdfHref(data.company, 'principles'),
          },
        ]),
  ];

  return (
    <PoliciesShell
      data={data}
      current="hub"
      title="Policies"
      sub="The few rules and the beliefs everyone here works by, in plain words. Read them here, or keep a PDF."
    >
      {next ? (
        <Link
          href={`${base}/${HOLIDAYS_PAGE.path}`}
          className={cn(
            card,
            'flex items-center gap-3 p-4 transition-colors hover:bg-white/[0.04] auto-light:hover:bg-neutral-50',
          )}
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-400/10 text-amber-300 auto-light:bg-amber-100 auto-light:text-amber-700">
            <span className="material-symbols-outlined text-[22px]">
              event_available
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className={cn('block text-[12px]', muted)}>Next holiday</span>
            <span className="block truncate text-[15px] font-medium text-white auto-light:text-neutral-950">
              {next.name}
            </span>
          </span>
          <span className={cn('text-[13px]', muted)}>
            {weekdayName(next.date)} {shortDate(next.date)}
          </span>
          <span className="material-symbols-outlined text-[18px] text-neutral-500">
            chevron_right
          </span>
        </Link>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <article key={c.key} className={cn(card, 'flex flex-col p-5')}>
            <span className="grid size-10 place-items-center rounded-xl bg-white/[0.06] text-neutral-200 auto-light:bg-black/[0.05] auto-light:text-neutral-700">
              <span className="material-symbols-outlined text-[22px]">
                {c.icon}
              </span>
            </span>
            <h2 className={cn(h2, 'mt-4')}>{c.title}</h2>
            <p className={cn('mt-1 flex-1 text-[13px] leading-relaxed', muted)}>
              {c.blurb}
            </p>
            <p className="mt-4 text-[11px] text-neutral-500">{c.meta}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href={`${base}/${c.path}`} className={btnPrimary}>
                Open
                <span className="material-symbols-outlined text-[16px]">
                  arrow_forward
                </span>
              </Link>
              {c.pdf ? (
                <a href={c.pdf} className={btnGhost}>
                  <span className="material-symbols-outlined text-[16px]">
                    download
                  </span>
                  PDF
                </a>
              ) : null}
            </div>
          </article>
        ))}
      </div>
      {!cards.length ? (
        <p className={cn('text-[14px]', muted)}>
          No policies are shared here yet.
        </p>
      ) : null}
    </PoliciesShell>
  );
};
