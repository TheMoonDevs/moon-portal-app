import Link from 'next/link';
import type { ReactNode } from 'react';

import type { PolicyKind } from '@/lib/policies/info';
import { policiesBase, POLICY_INFO } from '@/lib/policies/info';
import type { PoliciesPageData } from '@/lib/policies/server';
import { cn } from '@/lib/utils';

import { CompanySwitch } from './CompanySwitch';
import { policyMono, policySans } from './fonts';

/** Small mono label used across the policy pages. */
export const Label = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <p
    className={cn(
      'font-[family-name:var(--pol-mono)] text-[11px] uppercase tracking-[0.14em] text-[#b4432e] dark:text-[#ff8a6b]',
      className,
    )}
  >
    {children}
  </p>
);

/*
 * The frame of the Company policies pages: a quiet top bar with the policies,
 * the company switch and Edit for signed-in people, and a footer. There is
 * no company name or logo on these pages: the defaults are every company's.
 */
export const PoliciesShell = ({
  data,
  current,
  children,
}: {
  data: PoliciesPageData;
  current: PolicyKind | 'hub';
  children: ReactNode;
}) => {
  const base = policiesBase(data.company);
  const links = [
    { key: 'hub', label: 'All policies', href: base },
    ...(Object.keys(POLICY_INFO) as PolicyKind[])
      .filter((k) => !data.policies[k].hidden)
      .map((k) => ({
        key: k,
        label: POLICY_INFO[k].title,
        href: `${base}/${POLICY_INFO[k].path}`,
      })),
  ];
  return (
    <div
      className={cn(
        policySans.variable,
        policyMono.variable,
        'min-h-dvh bg-[#f7f4ee] font-[family-name:var(--pol-sans)] text-[#1b1820] dark:bg-[#0d0c10] dark:text-[#ece8f1]',
      )}
    >
      <header className="sticky top-0 z-20 border-b border-black/[.06] bg-[#f7f4ee]/85 backdrop-blur dark:border-white/[.07] dark:bg-[#0d0c10]/85">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6">
          <Link
            href={base}
            className="flex items-center gap-2 text-[15px] font-extrabold tracking-tight"
          >
            <span className="material-symbols-outlined text-[20px] text-[#d4513a]">
              menu_book
            </span>
            Company policies
          </Link>
          <nav
            aria-label="Policies"
            className="order-3 flex w-full gap-1 overflow-x-auto text-[13px] sm:order-none sm:w-auto"
          >
            {links.map((l) => (
              <Link
                key={l.key}
                href={l.href}
                aria-current={l.key === current ? 'page' : undefined}
                className={cn(
                  'whitespace-nowrap rounded-full px-3 py-1.5 text-black/60 transition-colors hover:bg-black/[.05] hover:text-black dark:text-white/60 dark:hover:bg-white/[.07] dark:hover:text-white',
                  l.key === current &&
                    'bg-black/[.07] font-semibold text-black dark:bg-white/[.1] dark:text-white',
                )}
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {data.mine.length > 1 ||
            (data.mine.length === 1 && !data.company) ? (
              <CompanySwitch
                companies={data.mine.map((c) => ({
                  slug: c.slug,
                  name: c.name,
                }))}
                current={data.company?.slug ?? null}
                page={current === 'hub' ? '' : POLICY_INFO[current].path}
              />
            ) : null}
            {data.owner && data.company ? (
              <Link
                href={`${base}/edit${current === 'hub' ? '' : `?policy=${current}`}`}
                className="flex items-center gap-1 rounded-full border border-black/10 px-3 py-1.5 text-[13px] font-semibold hover:bg-black/[.05] dark:border-white/15 dark:hover:bg-white/[.07]"
              >
                <span className="material-symbols-outlined text-[16px]">
                  edit
                </span>
                Edit
              </Link>
            ) : null}
          </div>
        </div>
      </header>
      {children}
      <footer className="mx-auto max-w-5xl px-4 pb-14 pt-6 text-[12px] text-black/45 dark:text-white/40 sm:px-6">
        {data.company
          ? 'These are this company’s policies. Questions about them go to your lead or the company’s owners.'
          : 'These are the default policies every company on the portal starts with. A company’s owners can change them for their own team.'}
      </footer>
    </div>
  );
};
