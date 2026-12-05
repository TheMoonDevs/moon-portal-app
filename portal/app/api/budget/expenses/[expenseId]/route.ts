import { deleteExpense, saveExpense } from '@/lib/budget/edit';
import { ownerChange } from '@/lib/budget/routes';

export const dynamic = 'force-dynamic';

type Params = { params: { expenseId: string } };

/** Changes an expense; same fields as adding one. */
export async function PUT(request: Request, { params }: Params) {
  const body = await request.json().catch(() => ({}));
  return ownerChange(body, (user, companyId) =>
    saveExpense(user, companyId, params.expenseId, body),
  );
}

/** Deletes an expense: `?companyId=&period=&at=`. */
export async function DELETE(request: Request, { params }: Params) {
  const q = new URL(request.url).searchParams;
  return ownerChange(
    {
      companyId: q.get('companyId'),
      view: { period: q.get('period'), at: q.get('at') },
    },
    (user, companyId) => deleteExpense(user, companyId, params.expenseId),
  );
}
