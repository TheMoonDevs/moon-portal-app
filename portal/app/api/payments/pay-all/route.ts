import {
  payAll,
  paymentFailure,
  paymentsView,
  requirePayments,
} from '@/lib/payments/server';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * Marks every payment due on one day paid: `{ companyId, dueOn, method?,
 * reference?, paidOn? }`. Answers with how many and the Payments view.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const companyId = typeof body?.companyId === 'string' ? body.companyId : '';
  try {
    const { response, actor } = await requirePayments(
      companyId,
      'payments:edit',
    );
    if (response) return response;
    const count = await payAll(actor, companyId, body);
    return ok({ count, ...(await paymentsView(actor, companyId)) });
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}
