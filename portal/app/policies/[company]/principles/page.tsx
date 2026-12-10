import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { PrinciplesArticle } from '@/components/screens/Policies/PrinciplesArticle';
import { policiesPage } from '@/lib/policies/server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Core principles',
  robots: { index: false, follow: false },
};

export default async function CompanyPrinciples({
  params,
}: {
  params: { company: string };
}) {
  const data = await policiesPage(params.company);
  if (data.missing) notFound();
  return <PrinciplesArticle data={data} />;
}
