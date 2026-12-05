import { addOneOff } from '@/lib/payments/claims';
import {
  paymentFailure,
  paymentsView,
  requirePayments,
} from '@/lib/payments/server';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * Adds a one-off payment for someone, paid on the next Monday:
 * `{ companyId, userId, amount, title, after? }`. Answers with the whole
 * Payments view.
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
    await addOneOff(actor, companyId, body);
    return ok(await paymentsView(actor, companyId));
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}
