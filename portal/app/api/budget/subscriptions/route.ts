import { saveSubscription } from '@/lib/budget/edit';
import { ownerChange } from '@/lib/budget/routes';

export const dynamic = 'force-dynamic';

/**
 * Adds a subscription: `{ companyId, name, vendor?, amount, cycle,
 * nextOn, categoryId, note?, view }`.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  return ownerChange(body, (user, companyId) =>
    saveSubscription(user, companyId, null, body),
  );
}
