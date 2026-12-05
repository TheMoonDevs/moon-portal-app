import { paymentFailure, requirePayments } from '@/lib/payments/server';
import { slipFileName, slipPdf } from '@/lib/payments/slip';
import { collections, toObjectId } from '@/lib/payments/store';
import { getSessionUser } from '@/lib/permissions/server';
import { fail } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * A paid payment's payslip or receipt as a PDF: for the person it paid, and
 * those who see Payments in its company. `?download=1` saves it instead of
 * opening it.
 */
export async function GET(
  request: Request,
  { params }: { params: { paymentId: string } },
) {
  const user = await getSessionUser();
  if (!user) return fail(401, 'Authentication required.');
  try {
    const id = toObjectId(params.paymentId);
    const { payments } = await collections();
    const p = id ? await payments.findOne({ _id: id }) : null;
    if (!p) return fail(404, 'Payment not found.');
    if (p.userId !== user.id) {
      const { response } = await requirePayments(p.companyId, 'payments:read');
      if (response) return response;
    }
    if (p.status !== 'PAID')
      return fail(409, 'It has a payslip once it is marked paid.');
    const { bytes, slip } = await slipPdf(p);
    const download = new URL(request.url).searchParams.get('download') === '1';
    return new Response(Buffer.from(bytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${slipFileName(p, slip)}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (e) {
    const { status, error } = paymentFailure(e);
    return fail(status, error);
  }
}
