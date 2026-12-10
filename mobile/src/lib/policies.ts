import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';
import type { Workspace } from '@/lib/types';

/**
 * Where the person's companies' policies live on the website: one per
 * company, by name, or the defaults every company starts with when they are
 * in none. The pages are open to anyone, so the app's browser needs no login.
 */
export function policyScopes(workspace: Workspace | undefined) {
  const companies = (workspace?.companies ?? [])
    .map((c) => c.company)
    .filter((c) => !c.isPersonal)
    .sort((a, b) => a.name.localeCompare(b.name));
  return companies.length
    ? companies.map((c) => ({ key: c.id, name: c.name, base: `/policies/${c.slug || c.id}` }))
    : [{ key: 'default', name: '', base: '/policies' }];
}

/** The person's companies, for their policy pages. */
export function usePolicyScopes() {
  const query = useQuery({
    queryKey: ['workspace'],
    queryFn: () => api<Workspace>('/api/workspace'),
  });
  return { query, scopes: policyScopes(query.data) };
}
