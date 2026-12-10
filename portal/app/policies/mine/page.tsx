import { redirect } from 'next/navigation';

import { getSessionUser } from '@/lib/permissions/server';
import { companiesOf } from '@/lib/policies/store';

export const dynamic = 'force-dynamic';

/**
 * The Policies and Holidays shortcuts: the person's company's policies (the first, by
 * name, when they are in several; the page has a switch), or the defaults.
 */
export default async function MyPolicies({
  searchParams,
}: {
  searchParams: { page?: string };
}) {
  const user = await getSessionUser().catch(() => null);
  const companies = user ? await companiesOf(user.id) : [];
  const page = ['leave', 'holidays', 'principles'].includes(
    searchParams.page ?? '',
  )
    ? `/${searchParams.page}`
    : '';
  redirect(
    companies.length
      ? `/policies/${companies[0].slug}${page}`
      : `/policies${page}`,
  );
}
