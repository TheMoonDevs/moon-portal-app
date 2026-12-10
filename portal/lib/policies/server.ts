import { getSessionUser } from '@/lib/permissions/server';

import { DEFAULT_SCOPE } from './info';
import {
  canEditPolicies,
  companiesOf,
  companyBySlug,
  loadPolicies,
} from './store';

/**
 * Everything a policies page needs: the company (null for the default),
 * its policies as shown, and, when someone is signed in, their companies
 * (for the switcher) and whether they may edit this one's (its admins).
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
  const canEdit = !!company && (await canEditPolicies(user, company.id));
  return {
    missing: false as const,
    company,
    policies,
    mine,
    canEdit,
    signedIn: !!user,
  };
}

export type PoliciesPageData = Exclude<
  Awaited<ReturnType<typeof policiesPage>>,
  { missing: true }
>;
