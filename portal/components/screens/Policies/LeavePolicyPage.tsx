import Link from 'next/link';

import { HOLIDAYS_PAGE, pdfHref, policiesBase } from '@/lib/policies/info';
import { longDate } from '@/lib/policies/leave';
import type { PoliciesPageData } from '@/lib/policies/server';
import { cn } from '@/lib/utils';

import { PoliciesHub, readingMinutes } from './PoliciesHub';
import { PoliciesShell } from './PoliciesShell';
import { PolicyActions } from './PolicyActions';
import { card, h2, muted } from './ui';

const SectionTitle = ({ children }: { children: string }) => (
  <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-neutral-500">
    {children}
  </p>
);

/** /policies/leave and /policies/<company>/leave */
export const LeavePolicyPage = ({ data }: { data: PoliciesPageData }) => {
  const shown = data.policies.leave;
  if (shown.hidden) return <PoliciesHub data={data} />;
  const policy = shown.content;
  return (
    <PoliciesShell
      data={data}
      current="leave"
      title="Holiday & leave policy"
      sub={`${readingMinutes('leave', data.policies)} min read · Last updated ${longDate(shown.updated)}`}
      actions={
        <PolicyActions
          pdf={pdfHref(data.company, 'leave')}
          title="Holiday & leave policy"
        />
      }
    >
      <div className="grid max-w-3xl gap-3">
        <section className={cn(card, 'p-5 md:p-6')}>
          <SectionTitle>In short</SectionTitle>
          <p className="mt-2 text-[17px] leading-relaxed text-white auto-light:text-neutral-950">
            {policy.inShort}
          </p>
        </section>

        <section className={cn(card, 'p-5 md:p-6')}>
          <SectionTitle>The rules</SectionTitle>
          <ol className="mt-3 divide-y divide-white/[0.06] auto-light:divide-black/[0.06]">
            {policy.rules.map((r, i) => (
              <li
                key={`${i}-${r.title}`}
                className="flex gap-3 py-3 first:pt-1 last:pb-0"
              >
                <span className="mt-px grid size-6 shrink-0 place-items-center rounded-full bg-white/[0.06] text-[11px] font-medium tabular-nums text-neutral-300 auto-light:bg-black/[0.05] auto-light:text-neutral-600">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <h3 className="text-[15px] font-medium text-white auto-light:text-neutral-950">
                    {r.title}
                  </h3>
                  <p
                    className={cn('mt-0.5 text-[14px] leading-relaxed', muted)}
                  >
                    {r.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {policy.example ? (
          <section className={cn(card, 'p-5 md:p-6')}>
            <SectionTitle>An example</SectionTitle>
            <p className="mt-2 text-[15px] leading-relaxed text-neutral-200 auto-light:text-neutral-800">
              {policy.example}
            </p>
          </section>
        ) : null}

        <Link
          href={`${policiesBase(data.company)}/${HOLIDAYS_PAGE.path}`}
          className={cn(
            card,
            'flex items-center gap-3 p-5 transition-colors hover:bg-white/[0.04] auto-light:hover:bg-neutral-50',
          )}
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-400/10 text-amber-300 auto-light:bg-amber-100 auto-light:text-amber-700">
            <span className="material-symbols-outlined text-[22px]">
              {HOLIDAYS_PAGE.icon}
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className={cn(h2, 'block')}>Holidays and planner</span>
            <span className={cn('block text-[13px]', muted)}>
              See this year’s days off, and plan a month to see how much would
              be cut.
            </span>
          </span>
          <span className="material-symbols-outlined text-[20px] text-neutral-500">
            chevron_right
          </span>
        </Link>
      </div>
    </PoliciesShell>
  );
};
