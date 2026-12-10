import { pdfHref } from '@/lib/policies/info';
import { longDate } from '@/lib/policies/leave';
import type { PoliciesPageData } from '@/lib/policies/server';
import { cn } from '@/lib/utils';

import { PoliciesHub, readingMinutes } from './PoliciesHub';
import { PoliciesShell } from './PoliciesShell';
import { PolicyActions } from './PolicyActions';
import { card, muted } from './ui';

const Small = ({
  children,
  className,
}: {
  children: string;
  className?: string;
}) => (
  <p
    className={cn(
      'text-[11px] font-medium uppercase tracking-[0.2em] text-neutral-500',
      className,
    )}
  >
    {children}
  </p>
);

/*
 * /policies/principles and /policies/<company>/principles: the dreams, the
 * how, and one card per principle, with a list to jump between them on
 * wide screens. Everything comes from the company's (or the default) doc.
 */
export const PrinciplesArticle = ({ data }: { data: PoliciesPageData }) => {
  const shown = data.policies.principles;
  if (shown.hidden) return <PoliciesHub data={data} />;
  const doc = shown.content;
  return (
    <PoliciesShell
      data={data}
      current="principles"
      title="Core principles"
      sub={`${readingMinutes('principles', data.policies)} min read · Last updated ${longDate(shown.updated)}`}
      actions={
        <PolicyActions
          pdf={pdfHref(data.company, 'principles')}
          title="Core principles"
        />
      }
    >
      <div className="grid items-start gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav
          aria-label="Principles"
          className="hidden lg:sticky lg:top-6 lg:block"
        >
          <Small>On this page</Small>
          <ol className="mt-2 space-y-0.5 text-[13px]">
            {doc.principles.map((p, i) => (
              <li key={p.id}>
                <a
                  href={`#${p.id}`}
                  className="flex gap-2 rounded-lg px-2 py-1.5 text-neutral-400 hover:bg-white/[0.05] hover:text-white auto-light:text-neutral-600 auto-light:hover:bg-black/[0.04] auto-light:hover:text-neutral-950"
                >
                  <span className="w-4 shrink-0 tabular-nums text-neutral-600 auto-light:text-neutral-400">
                    {i + 1}
                  </span>
                  {p.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="grid min-w-0 max-w-3xl gap-3">
          <section className={cn(card, 'p-5 md:p-6')}>
            <h2 className="text-xl font-semibold tracking-tight text-white auto-light:text-neutral-950 md:text-2xl">
              {doc.intro.title}
            </h2>
            {doc.intro.body ? (
              <p className={cn('mt-2 text-[15px] leading-relaxed', muted)}>
                {doc.intro.body}
              </p>
            ) : null}
            {doc.intro.dreams.length ? (
              <ul className="mt-4 grid gap-2">
                {doc.intro.dreams.map((d) => (
                  <li
                    key={d}
                    className="flex items-start gap-2.5 rounded-xl bg-white/[0.04] px-3 py-2.5 text-[15px] font-medium text-white auto-light:bg-black/[0.03] auto-light:text-neutral-950"
                  >
                    <span className="material-symbols-outlined mt-px text-[18px] text-amber-300 auto-light:text-amber-600">
                      star
                    </span>
                    {d}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className={cn(card, 'p-5 md:p-6')}>
            <Small>The how</Small>
            <h2 className="mt-2 text-[17px] font-semibold text-white auto-light:text-neutral-950">
              {doc.how.title}
            </h2>
            <p className={cn('mt-1 text-[15px] leading-relaxed', muted)}>
              {doc.how.body}
            </p>
          </section>

          {doc.principles.map((p, i) => (
            <section
              key={p.id}
              id={p.id}
              className={cn(card, 'scroll-mt-6 p-5 md:p-6')}
            >
              <div className="flex items-start gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/[0.06] text-[13px] font-medium tabular-nums text-neutral-200 auto-light:bg-black/[0.05] auto-light:text-neutral-700">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <h2 className="text-[19px] font-semibold leading-snug tracking-tight text-white auto-light:text-neutral-950">
                    {p.title}
                  </h2>
                  <p className="mt-0.5 text-[15px] text-neutral-300 auto-light:text-neutral-700">
                    {p.short}
                  </p>
                </div>
              </div>
              {p.strike?.length ? (
                <p className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-[15px] font-medium text-neutral-500">
                  {p.strike.map((w) => (
                    <s key={w} className="decoration-rose-400 decoration-2">
                      {w}
                    </s>
                  ))}
                </p>
              ) : null}
              {p.body ? (
                <p className={cn('mt-3 text-[15px] leading-relaxed', muted)}>
                  {p.body}
                </p>
              ) : null}
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-emerald-400/[0.06] p-4 ring-1 ring-inset ring-emerald-400/15 auto-light:bg-emerald-50 auto-light:ring-emerald-200">
                  <Small className="text-emerald-400 auto-light:text-emerald-700">
                    Looks like
                  </Small>
                  <ul className="mt-2 space-y-1.5 text-[14px] leading-relaxed text-neutral-200 auto-light:text-neutral-800">
                    {p.looksLike.map((l) => (
                      <li key={l} className="flex gap-2">
                        <span className="material-symbols-outlined mt-0.5 text-[16px] text-emerald-400 auto-light:text-emerald-600">
                          check
                        </span>
                        {l}
                      </li>
                    ))}
                  </ul>
                </div>
                {p.notThis?.length ? (
                  <div className="rounded-xl bg-rose-400/[0.06] p-4 ring-1 ring-inset ring-rose-400/15 auto-light:bg-rose-50 auto-light:ring-rose-200">
                    <Small className="text-rose-400 auto-light:text-rose-700">
                      Not this
                    </Small>
                    <ul className="mt-2 space-y-1.5 text-[14px] leading-relaxed text-neutral-300 auto-light:text-neutral-700">
                      {p.notThis.map((l) => (
                        <li key={l} className="flex gap-2">
                          <span className="material-symbols-outlined mt-0.5 text-[16px] text-rose-400 auto-light:text-rose-600">
                            close
                          </span>
                          {l}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
              <p className="mt-4 flex items-start gap-2 rounded-xl bg-white/[0.04] px-3 py-2.5 text-[14px] text-neutral-200 auto-light:bg-black/[0.03] auto-light:text-neutral-800">
                <span className="material-symbols-outlined mt-px text-[18px] text-neutral-500">
                  help
                </span>
                <span>
                  <span className="font-medium">Ask yourself:</span> {p.ask}
                </span>
              </p>
            </section>
          ))}

          {doc.closing ? (
            <p className="px-1 pt-2 text-[17px] font-medium leading-snug text-white auto-light:text-neutral-950">
              {doc.closing}
            </p>
          ) : null}
        </div>
      </div>
    </PoliciesShell>
  );
};
