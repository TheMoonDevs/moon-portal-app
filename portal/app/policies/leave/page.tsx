import type { Metadata } from 'next';

import { LeavePolicyPage } from '@/components/screens/Policies/LeavePolicyPage';
import { policiesPage } from '@/lib/policies/server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Holiday & leave policy',
  description:
    'No paid leave, how a day off is made up on a weekend in the same month, and the holidays.',
};

export default async function LeavePolicy() {
  const data = await policiesPage(null);
  if (data.missing) return null;
  return <LeavePolicyPage data={data} />;
}
