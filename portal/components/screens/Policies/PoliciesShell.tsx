import Link from 'next/link';
import type { ReactNode } from 'react';

import { Bottombar } from '@/components/global/Bottombar';
import { ThemeToggle } from '@/components/global/ThemeToggle';
import { HOLIDAYS_PAGE, policiesBase, POLICY_INFO } from '@/lib/policies/info';
import type { PoliciesPageData } from '@/lib/policies/server';
import { cn } from '@/lib/utils';

import { CompanySwitch } from './CompanySwitch';
import { btnGhost, eyebrow, h1, muted, page, wrap } from './ui';

export type PoliciesPageKey = 'hub' | 'leave' | 'holidays' | 'principles';

/** The path of each page under a company's (or the default) policies. */
const PATHS: Record<PoliciesPageKey, string> = {
  hub: '',
  leave: POLICY_INFO.leave.path,
  holidays: HOLIDAYS_PAGE.path,
  principles: POLICY_INFO.principles.path,
};

/*
 * The frame of the Company policies pages, in the portal's own look: the
 * eyebrow and title like Goals, a row of tabs, the company switch and Edit
 * for the company's admins. Signed-in people get the portal's bar; anyone
 * else (a candidate following a link) sees the page on its own. There is no
 * company name on the pages: the defaults are every company's.
 *
 * `light` is the frame of a page that has its own look and its own title
 * (the Core principles story): a slim bar with the same tabs, always light
 * whatever the theme, and the page edge to edge under it.
 */
export const PoliciesShell = ({
  data,
  current,
  title,
  sub,
  actions,
  light = false,
  children,
}: {
  data: PoliciesPageData;
  current: PoliciesPageKey;
  title: string;
  sub?: ReactNode;
  actions?: ReactNode;
  light?: boolean;
  children: ReactNode;
}) => {
  const base = policiesBase(data.company);
  const leaveShown = !data.policies.leave.hidden;
  const tabs = [
    { key: 'hub', label: 'All', icon: 'menu_book', shown: true },
    {
      key: 'leave',
      label: 'Leave',
      icon: POLICY_INFO.leave.icon,
      shown: leaveShown,
    },
    {
      key: 'holidays',
      label: HOLIDAYS_PAGE.title,
      icon: HOLIDAYS_PAGE.icon,
      shown: leaveShown,
    },
    {
      key: 'principles',
      label: 'Principles',
      icon: POLICY_INFO.principles.icon,
      shown: !data.policies.principles.hidden,
    },
  ] as const;
  const href = (k: PoliciesPageKey) =>
    PATHS[k] ? `${base}/${PATHS[k]}` : base;
  const editKind = current === 'principles' ? 'principles' : 'leave';

  const tools = (
    <>
      {data.mine.length > 1 || (data.mine.length === 1 && !data.company) ? (
        <CompanySwitch
          companies={data.mine.map((c) => ({
            slug: c.slug,
            name: c.name,
          }))}
          current={data.company?.slug ?? null}
          page={PATHS[current]}
        />
      ) : null}
      {data.canEdit && data.company ? (
        <Link href={`${base}/edit?policy=${editKind}`} className={btnGhost}>
          <span className="material-symbols-outlined text-[16px]">edit</span>
          Edit
        </Link>
      ) : null}
    </>
  );
  const nav = (
    <nav
      aria-label="Policies"
      className="flex h-9 w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-full bg-white/[0.04] p-1 ring-1 ring-inset ring-white/[0.06] auto-light:bg-black/[0.035] auto-light:ring-black/[0.05]"
    >
      {tabs
        .filter((t) => t.shown)
        .map((t) => (
          <Link
            key={t.key}
            href={href(t.key)}
            aria-current={t.key === current ? 'page' : undefined}
            className={cn(
              'flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors',
              t.key === current
                ? 'bg-white text-neutral-950 shadow-sm auto-light:bg-neutral-900 auto-light:text-white'
                : 'text-neutral-400 hover:text-white auto-light:text-neutral-600 auto-light:hover:text-neutral-950',
            )}
          >
            <span className="material-symbols-outlined text-[15px]">
              {t.icon}
            </span>
            {t.label}
          </Link>
        ))}
    </nav>
  );
  const foot = data.company
    ? 'These are your company’s policies. Questions about them go to your lead or the company’s admins.'
    : 'These are the default policies every company on the portal starts with. A company’s admins can change them for their own team.';

  const body = light ? (
    <div className="force-light min-h-dvh bg-white text-neutral-900 [color-scheme:light]">
      <header className="sticky top-0 z-20 border-b border-black/[0.07] bg-white/85 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 md:px-8">
          <Link
            href={base}
            className="text-[11px] font-medium uppercase tracking-[0.2em] text-neutral-600 transition-colors hover:text-neutral-950"
          >
            Company policies
          </Link>
          {nav}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {tools}
          </div>
        </div>
      </header>
      {children}
      <footer className="mx-auto w-full max-w-5xl px-4 pb-28 pt-6 text-[12px] text-neutral-600 md:px-8 md:pb-12">
        {foot}
      </footer>
    </div>
  ) : (
    <div className={page}>
      <div className={cn(wrap, 'flex flex-col gap-6')}>
        <header className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
            <div className="mr-auto flex min-w-0 flex-col gap-1">
              <span className={eyebrow}>
                Company policies
                <ThemeToggle />
              </span>
              <h1 className={h1}>{title}</h1>
              {sub ? (
                <p className={cn('max-w-2xl text-[14px]', muted)}>{sub}</p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">{tools}</div>
          </div>
          {nav}
          {actions ? (
            <div className="flex flex-wrap gap-2">{actions}</div>
          ) : null}
        </header>
        {children}
        <footer className={cn('pb-4 text-[12px]', muted)}>{foot}</footer>
      </div>
    </div>
  );

  if (!data.signedIn) return body;
  return (
    <>
      <div className="md:pl-16">{body}</div>
      <Bottombar visible={true} />
    </>
  );
};
