import { parseBank, saveBank } from '@/lib/payments/bank';
import { myPayView } from '@/lib/payments/me';
import { paymentFailure } from '@/lib/payments/server';
import { getSessionUser } from '@/lib/permissions/server';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * Saves the signed-in person's own bank details: `{ pan, accountName,
 * accountNumber, ifsc, bankName, upi }` (blank clears one). Answers with My
 * pay, or `errors` by field.
 */
export async function PUT(request: Request) {
  const user = await getSessionUser();
  if (!user) return fail(401, 'Authentication required.');
  const body = await request.json().catch(() => ({}));
  const { bank, errors } = parseBank(body);
  if (Object.keys(errors).length)
    return Response.json(
      { status: 'fail', error: Object.values(errors)[0], errors },
      { status: 400 },
    );
  try {
    await saveBank(user.id, bank, user, 'My pay');
    return ok(await myPayView(user.id));
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}
