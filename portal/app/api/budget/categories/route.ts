import { changeCategories } from '@/lib/budget/edit';
import { ownerChange } from '@/lib/budget/routes';

export const dynamic = 'force-dynamic';

/**
 * One change to the categories: `{ companyId, action: 'add' | 'rename' |
 * 'archive' | 'restore' | 'move', id?, name?, parentId?, direction?, view }`.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  return ownerChange(body, (user, companyId) =>
    changeCategories(user, companyId, body),
  );
}
