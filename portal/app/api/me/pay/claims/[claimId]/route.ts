import { loadClaim, withdrawClaim } from '@/lib/payments/claims';
import { myPayView } from '@/lib/payments/me';
import { paymentFailure } from '@/lib/payments/server';
import { getSessionUser } from '@/lib/permissions/server';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/** Takes back one's own claim nobody has decided yet. Answers with My pay. */
export async function DELETE(
  _request: Request,
  { params }: { params: { claimId: string } },
) {
  const user = await getSessionUser();
  if (!user) return fail(401, 'Authentication required.');
  try {
    const claim = await loadClaim(params.claimId);
    await withdrawClaim(user, claim);
    return ok(await myPayView(user.id));
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}
