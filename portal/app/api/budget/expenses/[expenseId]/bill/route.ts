import { NextResponse } from 'next/server';

import {
  budgetCollections,
  budgetFailure,
  requireBudgetOwner,
} from '@/lib/budget/store';
import { signedBillUrl } from '@/lib/payments/storage';
import { toObjectId } from '@/lib/payments/store';
import { getSessionUser } from '@/lib/permissions/server';
import { fail } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/** Opens an expense's bill, for the company's owners. */
export async function GET(
  _request: Request,
  { params }: { params: { expenseId: string } },
) {
  const user = await getSessionUser();
  if (!user) return fail(401, 'Authentication required.');
  try {
    const { expenses } = await budgetCollections();
    const id = toObjectId(params.expenseId);
    const expense = id ? await expenses.findOne({ _id: id }) : null;
    if (!expense) return fail(404, 'That expense is gone.');
    const { response } = await requireBudgetOwner(expense.companyId);
    if (response) return response;
    if (!expense.bill) return fail(404, 'No bill was attached.');
    const url = await signedBillUrl(
      expense.bill.key,
      expense.bill.name,
      expense.bill.type,
    );
    return NextResponse.redirect(url, { status: 302 });
  } catch (e) {
    const { status, error } = budgetFailure(e);
    return fail(status, error);
  }
}
