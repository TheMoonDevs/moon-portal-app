import { saveExpense } from '@/lib/budget/edit';
import { ownerChange } from '@/lib/budget/routes';

export const dynamic = 'force-dynamic';

/**
 * Adds an expense: `{ companyId, title, vendor?, amount, spentOn,
 * categoryId, note?, bill?, readFromBill?, view }`.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  return ownerChange(body, (user, companyId) =>
    saveExpense(user, companyId, null, body),
  );
}
