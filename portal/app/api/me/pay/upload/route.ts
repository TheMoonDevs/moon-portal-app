import { billUpload } from '@/lib/payments/claims';
import { paymentFailure } from '@/lib/payments/server';
import { getSessionUser } from '@/lib/permissions/server';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * A signed link to upload a bill straight to private storage:
 * `{ companyId, fileName, fileType, size }` → `{ key, url, headers }`.
 */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return fail(401, 'Authentication required.');
  const body = await request.json().catch(() => ({}));
  try {
    return ok(await billUpload(user, body));
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}
