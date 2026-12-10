import type { Metadata } from 'next';

import { PoliciesHub } from '@/components/screens/Policies/PoliciesHub';
import { policiesPage } from '@/lib/policies/server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Company policies',
  description:
    'The holiday and leave policy and the core principles, in plain words.',
};

export default async function Policies() {
  const data = await policiesPage(null);
  if (data.missing) return null;
  return <PoliciesHub data={data} />;
}
