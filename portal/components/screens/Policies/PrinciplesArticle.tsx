import { pdfHref } from '@/lib/policies/info';
import { longDate } from '@/lib/policies/leave';
import type { PoliciesPageData } from '@/lib/policies/server';

import { PoliciesHub, readingMinutes } from './PoliciesHub';
import { PoliciesShell } from './PoliciesShell';
import { PolicyActions } from './PolicyActions';

/*
 * /policies/principles and /policies/<company>/principles, as a readable
 * dark article. The full scroll-story version of this page is being built
 * separately; it takes the same `doc` and replaces this component.
 */
export const PrinciplesArticle = ({ data }: { data: PoliciesPageData }) => {
  const shown = data.policies.principles;
  if (shown.hidden) return <PoliciesHub data={data} />;
  const doc = shown.content;
  return (
    <PoliciesShell data={data} current="principles">
      <div className="bg-[#08060c] text-[#f3eff7]">
        <main className="mx-auto max-w-3xl px-5 pb-24 pt-16 sm:pt-24">
          <p className="font-[family-name:var(--pol-mono)] text-[11px] uppercase tracking-[0.16em] text-[#ff9b7f]">
            Core principles · {readingMinutes('principles', data.policies)} min
            read · Last updated {longDate(shown.updated)}
          </p>
          <h1 className="mt-5 bg-[linear-gradient(90deg,#ffa53d_0%,#ff5a4a_35%,#ff4f8b_65%,#b39cff_100%)] bg-clip-text text-[52px] font-extrabold leading-[0.95] tracking-[-0.04em] text-transparent sm:text-[84px]">
            {doc.intro.title}
          </h1>
          {doc.intro.body ? (
            <p className="mt-6 text-[19px] leading-relaxed text-white/70">
              {doc.intro.body}
            </p>
          ) : null}
          <ul className="mt-8 space-y-3">
            {doc.intro.dreams.map((d) => (
              <li
                key={d}
                className="text-[26px] font-extrabold leading-tight tracking-tight sm:text-[34px]"
              >
                {d}
              </li>
            ))}
          </ul>
          <div className="mt-8">
            <PolicyActions
              dark
              pdf={pdfHref(data.company, 'principles')}
              title="Core principles"
            />
          </div>

          <section className="mt-24">
            <h2 className="text-[32px] font-extrabold leading-tight tracking-tight sm:text-[44px]">
              {doc.how.title}
            </h2>
            <p className="mt-4 text-[18px] leading-relaxed text-white/70">
              {doc.how.body}
            </p>
          </section>

          {doc.principles.map((p, i) => (
            <section key={p.id} id={p.id} className="mt-24 scroll-mt-20">
              <p className="font-[family-name:var(--pol-mono)] text-[12px] text-[#ff4f8b]">
                {String(i + 1).padStart(2, '0')} /{' '}
                {String(doc.principles.length).padStart(2, '0')}
              </p>
              <h2 className="mt-3 text-[38px] font-extrabold leading-none tracking-[-0.03em] sm:text-[56px]">
                {p.title}
              </h2>
              <p className="mt-4 text-[20px] font-semibold text-[#ffb08f]">
                {p.short}
              </p>
              {p.strike?.length ? (
                <p className="mt-6 flex flex-wrap gap-x-4 gap-y-1 text-[24px] font-extrabold text-white/40">
                  {p.strike.map((w) => (
                    <s
                      key={w}
                      className="decoration-[#ff4f8b] decoration-[3px]"
                    >
                      {w}
                    </s>
                  ))}
                </p>
              ) : null}
              {p.body ? (
                <p className="mt-5 text-[17px] leading-relaxed text-white/75">
                  {p.body}
                </p>
              ) : null}
              <div className="mt-7 grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl bg-white/[.05] p-5">
                  <p className="font-[family-name:var(--pol-mono)] text-[10px] uppercase tracking-[0.14em] text-[#7ee0a5]">
                    Looks like
                  </p>
                  <ul className="mt-3 space-y-2 text-[15px] leading-relaxed text-white/80">
                    {p.looksLike.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </div>
                {p.notThis?.length ? (
                  <div className="rounded-2xl bg-white/[.05] p-5">
                    <p className="font-[family-name:var(--pol-mono)] text-[10px] uppercase tracking-[0.14em] text-[#ff7a8a]">
                      Not this
                    </p>
                    <ul className="mt-3 space-y-2 text-[15px] leading-relaxed text-white/60">
                      {p.notThis.map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
              <p className="mt-6 border-l-2 border-[#ff4f8b] pl-4 text-[18px] italic text-white/85">
                Ask yourself: {p.ask}
              </p>
            </section>
          ))}

          {doc.closing ? (
            <p className="mt-28 text-[30px] font-extrabold leading-tight tracking-tight sm:text-[40px]">
              {doc.closing}
            </p>
          ) : null}
        </main>
      </div>
    </PoliciesShell>
  );
};
