import { NextResponse } from 'next/server';

import { loadClaim } from '@/lib/payments/claims';
import { paymentFailure, requirePayments } from '@/lib/payments/server';
import { signedBillUrl } from '@/lib/payments/storage';
import { getSessionUser } from '@/lib/permissions/server';
import { fail } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/** Opens a claim's bill: for the person who asked, and those who see Payments. */
export async function GET(
  _request: Request,
  { params }: { params: { claimId: string } },
) {
  const user = await getSessionUser();
  if (!user) return fail(401, 'Authentication required.');
  try {
    const claim = await loadClaim(params.claimId);
    if (claim.userId !== user.id) {
      const { response } = await requirePayments(
        claim.companyId,
        'payments:read',
      );
      if (response) return response;
    }
    if (!claim.bill) return fail(404, 'No bill was attached.');
    const url = await signedBillUrl(
      claim.bill.key,
      claim.bill.name,
      claim.bill.type,
    );
    return NextResponse.redirect(url, { status: 302 });
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}
