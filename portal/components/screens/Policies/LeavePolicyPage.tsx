import { icsHref, pdfHref } from '@/lib/policies/info';
import { longDate } from '@/lib/policies/leave';
import type { PoliciesPageData } from '@/lib/policies/server';

import { HolidaysList } from './HolidaysList';
import { LeaveTryIt } from './LeaveTryIt';
import { PoliciesHub, readingMinutes } from './PoliciesHub';
import { Label, PoliciesShell } from './PoliciesShell';
import { PolicyActions } from './PolicyActions';

/** /policies/leave and /policies/<company>/leave */
export const LeavePolicyPage = ({ data }: { data: PoliciesPageData }) => {
  const shown = data.policies.leave;
  if (shown.hidden) return <PoliciesHub data={data} />;
  const policy = shown.content;
  return (
    <PoliciesShell data={data} current="leave">
      <main className="mx-auto max-w-5xl px-4 pb-6 pt-12 sm:px-6 sm:pt-16">
        <Label>
          Policy · {readingMinutes('leave', data.policies)} min read · Last
          updated {longDate(shown.updated)}
        </Label>
        <h1 className="mt-3 max-w-3xl text-[42px] font-extrabold leading-[0.98] tracking-[-0.035em] sm:text-[64px]">
          Holiday &amp; leave policy
        </h1>
        <div className="mt-6">
          <PolicyActions
            pdf={pdfHref(data.company, 'leave')}
            title="Holiday & leave policy"
            extra={[
              {
                label: 'Add holidays to my calendar',
                icon: 'calendar_add_on',
                href: icsHref(data.company),
              },
            ]}
          />
        </div>

        <section
          aria-label="In short"
          className="relative mt-10 overflow-hidden rounded-[28px] bg-[#1b1820] p-7 text-white sm:p-10"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-28 -right-20 size-72 rounded-full bg-[radial-gradient(circle,#ff6a4a_0%,#e0337a_45%,transparent_70%)] opacity-40 blur-2xl"
          />
          <p className="relative font-[family-name:var(--pol-mono)] text-[11px] uppercase tracking-[0.14em] text-[#ff9b7f]">
            In short
          </p>
          <p className="relative mt-3 max-w-3xl text-[22px] font-semibold leading-snug tracking-[-0.01em] sm:text-[28px]">
            {policy.inShort}
          </p>
        </section>

        <section className="mt-14 grid gap-10 md:grid-cols-[220px_minmax(0,1fr)]">
          <div>
            <Label>The rules</Label>
            <h2 className="mt-2 text-[28px] font-extrabold leading-tight tracking-tight">
              {policy.rules.length} things to know
            </h2>
          </div>
          <ol className="space-y-6">
            {policy.rules.map((r, i) => (
              <li key={`${i}-${r.title}`} className="flex gap-4">
                <span className="mt-0.5 font-[family-name:var(--pol-mono)] text-[13px] text-[#d4513a]">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div>
                  <h3 className="text-[18px] font-bold leading-snug">
                    {r.title}
                  </h3>
                  <p className="mt-1 text-[15px] leading-relaxed text-black/65 dark:text-white/65">
                    {r.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {policy.example ? (
          <section className="mt-14 grid gap-10 md:grid-cols-[220px_minmax(0,1fr)]">
            <div>
              <Label>An example</Label>
              <h2 className="mt-2 text-[28px] font-extrabold leading-tight tracking-tight">
                How it adds up
              </h2>
            </div>
            <p className="text-[17px] leading-relaxed">{policy.example}</p>
          </section>
        ) : null}

        <section className="mt-14">
          <Label>Try it</Label>
          <h2 className="mt-2 text-[28px] font-extrabold leading-tight tracking-tight">
            Plan a month
          </h2>
          <p className="mb-5 mt-2 max-w-xl text-[15px] text-black/60 dark:text-white/60">
            Tap the days you would take off and the weekend days you would work.
            This is only a calculator; nothing is saved.
          </p>
          <LeaveTryIt holidays={policy.holidays} />
        </section>

        <section id="holidays" className="mt-16 scroll-mt-20">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <Label>Holidays</Label>
              <h2 className="mt-2 text-[28px] font-extrabold leading-tight tracking-tight">
                Days off for everyone
              </h2>
            </div>
            <a
              href={icsHref(data.company)}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#b4432e] hover:underline dark:text-[#ff8a6b]"
            >
              <span className="material-symbols-outlined text-[17px]">
                calendar_add_on
              </span>
              Add to my calendar
            </a>
          </div>
          <p className="mb-5 mt-2 max-w-xl text-[15px] text-black/60 dark:text-white/60">
            Holidays are not cut from pay. The list can change during the year;
            this page always shows the latest.
          </p>
          <HolidaysList holidays={policy.holidays} />
        </section>
      </main>
    </PoliciesShell>
  );
};
