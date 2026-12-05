import {
  paymentFailure,
  paymentsView,
  requirePayments,
  saveSetup,
} from '@/lib/payments/server';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * Saves one person's pay set-up: `{ companyId, userId, paid, amount, cycle,
 * payDay, startDate, endDate, method, note, effectiveFrom }`. Answers with
 * the whole Payments view, since pay dates follow from it.
 */
export async function PUT(request: Request) {
  const body = await request.json().catch(() => ({}));
  const companyId = typeof body?.companyId === 'string' ? body.companyId : '';
  try {
    const { response, actor } = await requirePayments(
      companyId,
      'payments:edit',
    );
    if (response) return response;
    await saveSetup(actor, companyId, body);
    return ok(await paymentsView(actor, companyId));
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}
