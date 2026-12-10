import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { PoliciesHub } from '@/components/screens/Policies/PoliciesHub';
import { policiesPage } from '@/lib/policies/server';

export const dynamic = 'force-dynamic';

// A company's own copy: readable by anyone with the link, kept out of search.
export const metadata: Metadata = {
  title: 'Company policies',
  robots: { index: false, follow: false },
};

export default async function CompanyPolicies({
  params,
}: {
  params: { company: string };
}) {
  const data = await policiesPage(params.company);
  if (data.missing) notFound();
  return <PoliciesHub data={data} />;
}
