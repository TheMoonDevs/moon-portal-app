import {
  changePayment,
  companyOfPayment,
  paymentFailure,
  paymentsView,
  requirePayments,
} from '@/lib/payments/server';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * One change to a payment: `{ action: 'pay' | 'unpay' | 'skip' | 'unskip' |
 * 'addLine' | 'removeLine', … }` (see lib/payments/server changePayment).
 * Answers with the whole Payments view.
 */
export async function POST(
  request: Request,
  { params }: { params: { paymentId: string } },
) {
  const body = await request.json().catch(() => ({}));
  try {
    const companyId = await companyOfPayment(params.paymentId);
    if (!companyId) return fail(404, 'Payment not found.');
    const { response, actor } = await requirePayments(
      companyId,
      'payments:edit',
    );
    if (response) return response;
    await changePayment(actor, companyId, params.paymentId, body);
    return ok(await paymentsView(actor, companyId));
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}
