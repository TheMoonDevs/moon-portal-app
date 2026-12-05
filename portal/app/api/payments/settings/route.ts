import {
  paymentFailure,
  paymentsView,
  requirePayments,
  saveSettings,
} from '@/lib/payments/server';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * Who gets the Monday payments task: `{ companyId, mondayTaskUserId }`
 * (null for the company's first owner). Answers with the Payments view.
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
    await saveSettings(companyId, body);
    return ok(await paymentsView(actor, companyId));
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}
