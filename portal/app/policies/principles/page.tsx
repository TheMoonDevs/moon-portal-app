import type { Metadata } from 'next';

import { PrinciplesStory } from '@/components/screens/Policies/Principles/PrinciplesStory';
import { policiesPage } from '@/lib/policies/server';

export const dynamic = 'force-dynamic';

const description =
  'The dreams we chase and the principles behind how we work.';
// The page's own picture and names: no company and no logo, here either.
export const metadata: Metadata = {
  title: 'Core principles',
  description,
  openGraph: {
    title: 'Core principles',
    description,
    type: 'article',
    images: [
      { url: '/policies/principles/poster/cover', width: 1080, height: 1350 },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Core principles',
    description,
    images: ['/policies/principles/poster/cover'],
  },
};

export default async function Principles() {
  const data = await policiesPage(null);
  if (data.missing) return null;
  return <PrinciplesStory data={data} />;
}
