import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { LeavePolicyPage } from '@/components/screens/Policies/LeavePolicyPage';
import { policiesPage } from '@/lib/policies/server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Holiday & leave policy',
  robots: { index: false, follow: false },
};

export default async function CompanyLeavePolicy({
  params,
}: {
  params: { company: string };
}) {
  const data = await policiesPage(params.company);
  if (data.missing) notFound();
  return <LeavePolicyPage data={data} />;
}
