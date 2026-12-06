import { createClaim } from '@/lib/payments/claims';
import { myPayView } from '@/lib/payments/me';
import { paymentFailure } from '@/lib/payments/server';
import { getSessionUser } from '@/lib/permissions/server';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/** The signed-in person's pay, payments and claims (My pay). */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return fail(401, 'Authentication required.');
  try {
    return ok(await myPayView(user.id));
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}

/**
 * Asks for a payment: `{ companyId, kind: 'REIMBURSEMENT' | 'OTHER', title,
 * amount, spentOn?, note?, bill?: { key, name, type, size } }`. Answers with
 * My pay.
 */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return fail(401, 'Authentication required.');
  const body = await request.json().catch(() => ({}));
  try {
    await createClaim(user, body);
    return ok(await myPayView(user.id));
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}
