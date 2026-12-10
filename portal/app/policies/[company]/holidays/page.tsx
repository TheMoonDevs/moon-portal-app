import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HolidaysPage } from '@/components/screens/Policies/HolidaysPage';
import { policiesPage } from '@/lib/policies/server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Holidays',
  robots: { index: false, follow: false },
};

export default async function CompanyHolidays({
  params,
}: {
  params: { company: string };
}) {
  const data = await policiesPage(params.company);
  if (data.missing) notFound();
  return <HolidaysPage data={data} />;
}
