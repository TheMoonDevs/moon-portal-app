import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { PolicyEditor } from '@/components/screens/Policies/PolicyEditor';
import { policiesPage } from '@/lib/policies/server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Edit policies',
  robots: { index: false, follow: false },
};

/** A company's admins edit its policies here. */
export default async function EditPolicies({
  params,
  searchParams,
}: {
  params: { company: string };
  searchParams: { policy?: string };
}) {
  const data = await policiesPage(params.company);
  if (data.missing || !data.company) notFound();
  if (!data.signedIn)
    redirect(
      `/login?uri=${encodeURIComponent(`/policies/${params.company}/edit`)}`,
    );
  if (!data.canEdit) redirect(`/policies/${data.company.slug}`);
  return (
    <PolicyEditor
      company={data.company}
      initial={data.policies}
      start={searchParams.policy === 'principles' ? 'principles' : 'leave'}
    />
  );
}
