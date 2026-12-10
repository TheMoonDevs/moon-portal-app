import type { Metadata } from 'next';

import { HolidaysPage } from '@/components/screens/Policies/HolidaysPage';
import { policiesPage } from '@/lib/policies/server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Holidays' };

/** The default holidays and the month planner. */
export default async function DefaultHolidays() {
  const data = await policiesPage(null);
  if (data.missing) return null;
  return <HolidaysPage data={data} />;
}
