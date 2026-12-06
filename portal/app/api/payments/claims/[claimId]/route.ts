import { approveClaim, declineClaim, loadClaim } from '@/lib/payments/claims';
import {
  paymentFailure,
  paymentsView,
  requirePayments,
} from '@/lib/payments/server';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * Decides a claim: `{ action: 'approve', amount?, note? }` puts it on the
 * next Monday; `{ action: 'decline', reason }`. Answers with the whole
 * Payments view.
 */
export async function POST(
  request: Request,
  { params }: { params: { claimId: string } },
) {
  const body = await request.json().catch(() => ({}));
  try {
    const claim = await loadClaim(params.claimId);
    const { response, actor } = await requirePayments(
      claim.companyId,
      'payments:edit',
    );
    if (response) return response;
    if (body.action === 'approve') await approveClaim(actor, claim, body);
    else if (body.action === 'decline') await declineClaim(actor, claim, body);
    else return fail(400, 'Approve or decline.');
    return ok(await paymentsView(actor, claim.companyId));
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}
