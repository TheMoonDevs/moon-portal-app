/*
 * What the company policies are and where they live: shared by the pages,
 * the API and the app, with no server code so client components can use it.
 */

export const POLICY_KINDS = ['leave', 'principles'] as const;
export type PolicyKind = (typeof POLICY_KINDS)[number];

export const isPolicyKind = (k: unknown): k is PolicyKind =>
  POLICY_KINDS.includes(k as PolicyKind);

export const POLICY_INFO: Record<
  PolicyKind,
  { title: string; path: string; blurb: string; icon: string }
> = {
  leave: {
    title: 'Holiday & leave policy',
    path: 'leave',
    blurb:
      'How leave works, and how a day off is made up by working a weekend day in the same month.',
    icon: 'beach_access',
  },
  principles: {
    title: 'Core principles',
    path: 'principles',
    blurb:
      'The dreams we chase and the principles behind how we work, in plain words.',
    icon: 'auto_awesome',
  },
};

/**
 * The Holidays page: the holiday list and the month planner, both from the
 * leave policy. It is a page, not a policy of its own (no PDF of its own).
 */
export const HOLIDAYS_PAGE = {
  title: 'Holidays',
  path: 'holidays',
  blurb:
    'Days off for everyone this year, and a planner that shows what a month of leave costs.',
  icon: 'event',
};

/** When the default wording last changed (shown on default pages). */
export const DEFAULTS_UPDATED = '2026-12-10';

/** The scope in a policies link: `default`, or a company's slug or id. */
export const DEFAULT_SCOPE = 'default';

export interface CompanyRef {
  id: string;
  name: string;
  slug: string;
}

/** Where a company's (or the default) policies live on the website. */
export const policiesBase = (company: CompanyRef | null) =>
  company ? `/policies/${company.slug}` : '/policies';

/** The PDF of one policy, for a company or the default. */
export const pdfHref = (company: CompanyRef | null, kind: PolicyKind) =>
  `/api/policies/${company ? company.slug : DEFAULT_SCOPE}/${kind}?download=1`;

/** The holidays as a calendar file. */
export const icsHref = (company: CompanyRef | null) =>
  `/api/policies/${company ? company.slug : DEFAULT_SCOPE}/holidays`;
