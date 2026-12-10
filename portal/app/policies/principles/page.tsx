import type { Metadata } from 'next';

import { PrinciplesArticle } from '@/components/screens/Policies/PrinciplesArticle';
import { policiesPage } from '@/lib/policies/server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Core principles',
  description: 'The dreams we chase and the principles behind how we work.',
};

export default async function Principles() {
  const data = await policiesPage(null);
  if (data.missing) return null;
  return <PrinciplesArticle data={data} />;
}
