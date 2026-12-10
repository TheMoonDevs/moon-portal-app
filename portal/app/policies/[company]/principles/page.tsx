import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { PrinciplesStory } from '@/components/screens/Policies/Principles/PrinciplesStory';
import { policiesPage } from '@/lib/policies/server';

export const dynamic = 'force-dynamic';

export function generateMetadata({
  params,
}: {
  params: { company: string };
}): Metadata {
  const poster = `/policies/${params.company}/principles/poster/cover`;
  return {
    title: 'Core principles',
    robots: { index: false, follow: false },
    openGraph: {
      title: 'Core principles',
      type: 'article',
      images: [{ url: poster, width: 1080, height: 1350 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: 'Core principles',
      images: [poster],
    },
  };
}

export default async function CompanyPrinciples({
  params,
}: {
  params: { company: string };
}) {
  const data = await policiesPage(params.company);
  if (data.missing) notFound();
  return <PrinciplesStory data={data} />;
}
