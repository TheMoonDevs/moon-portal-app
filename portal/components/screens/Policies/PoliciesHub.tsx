import Link from 'next/link';

import type { PolicyKind } from '@/lib/policies/info';
import { pdfHref, policiesBase, POLICY_INFO } from '@/lib/policies/info';
import {
  longDate,
  nextHoliday,
  shortDate,
  weekdayName,
} from '@/lib/policies/leave';
import type { PrinciplesDoc } from '@/lib/policies/principles';
import type { PoliciesPageData } from '@/lib/policies/server';

import { Label, PoliciesShell } from './PoliciesShell';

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

/** /policies and /policies/<company>: what the policies are, one card each. */
export const PoliciesHub = ({ data }: { data: PoliciesPageData }) => {
  const base = policiesBase(data.company);
  const kinds = (Object.keys(POLICY_INFO) as PolicyKind[]).filter(
    (k) => !data.policies[k].hidden,
  );
  const next = data.policies.leave.hidden
    ? null
    : nextHoliday(data.policies.leave.content.holidays, today());
  return (
    <PoliciesShell data={data} current="hub">
      <main className="mx-auto max-w-5xl px-4 pb-10 pt-12 sm:px-6 sm:pt-20">
        <Label>How we work together</Label>
        <h1 className="mt-3 max-w-3xl text-[44px] font-extrabold leading-[0.98] tracking-[-0.035em] sm:text-[72px]">
          Company policies
        </h1>
        <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-black/65 dark:text-white/65">
          The few rules and the beliefs everyone here works by, written in plain
          words. Read them online, or keep a PDF.
        </p>

        {next ? (
          <Link
            href={`${base}/leave#holidays`}
            className="mt-7 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[13px] shadow-sm ring-1 ring-black/[.06] hover:ring-black/15 dark:bg-white/[.06] dark:ring-white/10"
          >
            <span className="material-symbols-outlined text-[17px] text-[#d4513a]">
              event
            </span>
            Next holiday: <b>{next.name}</b>
            <span className="text-black/50 dark:text-white/50">
              {weekdayName(next.date)} {shortDate(next.date)}
            </span>
          </Link>
        ) : null}

        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          {kinds.map((k, i) => {
            const info = POLICY_INFO[k];
            const shown = data.policies[k];
            const dark = k === 'principles';
            return (
              <article
                key={k}
                className={
                  dark
                    ? 'group relative flex flex-col overflow-hidden rounded-[28px] bg-[#120e18] p-7 text-white sm:p-9'
                    : 'group relative flex flex-col overflow-hidden rounded-[28px] bg-white p-7 ring-1 ring-black/[.06] dark:bg-white/[.04] dark:ring-white/10 sm:p-9'
                }
              >
                {dark ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-[radial-gradient(circle,#ff6a4a_0%,#e0337a_40%,transparent_70%)] opacity-50 blur-2xl transition-opacity group-hover:opacity-70"
                  />
                ) : null}
                <p
                  className={`font-[family-name:var(--pol-mono)] text-[11px] uppercase tracking-[0.14em] ${dark ? 'text-[#ff9b7f]' : 'text-[#b4432e] dark:text-[#ff8a6b]'}`}
                >
                  {String(i + 1).padStart(2, '0')} ·{' '}
                  {readingMinutes(k, data.policies)} min read
                </p>
                <h2 className="relative mt-4 text-[30px] font-extrabold leading-[1.02] -tracking-wide sm:text-[38px]">
                  {info.title}
                </h2>
                <p
                  className={`relative mt-3 max-w-sm text-[15px] leading-relaxed ${dark ? 'text-white/70' : 'text-black/60 dark:text-white/60'}`}
                >
                  {info.blurb}
                </p>
                <p
                  className={`relative mt-6 text-[12px] ${dark ? 'text-white/45' : 'text-black/40 dark:text-white/40'}`}
                >
                  Last updated {longDate(shown.updated)}
                </p>
                <div className="relative mt-6 flex flex-wrap gap-2">
                  <Link
                    href={`${base}/${info.path}`}
                    className={
                      dark
                        ? 'inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-[14px] font-semibold text-[#120e18] hover:bg-white/90'
                        : 'inline-flex items-center gap-1.5 rounded-full bg-[#1b1820] px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-black dark:bg-white dark:text-[#15121b]'
                    }
                  >
                    Read
                    <span className="material-symbols-outlined text-[17px] transition-transform group-hover:translate-x-0.5">
                      arrow_forward
                    </span>
                  </Link>
                  <a
                    href={pdfHref(data.company, k)}
                    className={
                      dark
                        ? 'inline-flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-2.5 text-[14px] font-semibold hover:bg-white/10'
                        : 'inline-flex items-center gap-1.5 rounded-full border border-black/10 px-4 py-2.5 text-[14px] font-semibold hover:bg-black/[.05] dark:border-white/15'
                    }
                  >
                    <span className="material-symbols-outlined text-[17px]">
                      download
                    </span>
                    PDF
                  </a>
                </div>
              </article>
            );
          })}
          {!kinds.length ? (
            <p className="text-black/60 dark:text-white/60">
              No policies are shared here yet.
            </p>
          ) : null}
        </div>
      </main>
    </PoliciesShell>
  );
};
