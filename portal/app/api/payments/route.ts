import {
  paymentFailure,
  paymentsView,
  requirePayments,
} from '@/lib/payments/server';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/** Admin > Payments for one company: people, upcoming and past payments. */
export async function GET(request: Request) {
  const companyId = new URL(request.url).searchParams.get('companyId');
  try {
    const { response, actor } = await requirePayments(
      companyId,
      'payments:read',
    );
    if (response) return response;
    return ok(await paymentsView(actor, companyId as string));
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}
