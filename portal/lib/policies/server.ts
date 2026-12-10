import { getSessionUser } from '@/lib/permissions/server';

import { DEFAULT_SCOPE } from './info';
import {
  companiesOf,
  companyBySlug,
  isCompanyOwner,
  loadPolicies,
} from './store';

/**
 * Everything a policies page needs: the company (null for the default),
 * its policies as shown, and, when someone is signed in, their companies
 * (for the switcher) and whether they own this one (for Edit).
 * `missing` when the link names no company we know.
 */
export async function policiesPage(scope: string | null) {
  const company =
    scope && scope !== DEFAULT_SCOPE ? await companyBySlug(scope) : null;
  if (scope && scope !== DEFAULT_SCOPE && !company)
    return { missing: true as const };
  const [policies, user] = await Promise.all([
    loadPolicies(company?.id ?? null),
    getSessionUser().catch(() => null),
  ]);
  const mine = user ? await companiesOf(user.id) : [];
  const owner =
    !!user && !!company && (await isCompanyOwner(user.id, company.id));
  return {
    missing: false as const,
    company,
    policies,
    mine,
    owner,
    signedIn: !!user,
  };
}

export type PoliciesPageData = Exclude<
  Awaited<ReturnType<typeof policiesPage>>,
  { missing: true }
>;
