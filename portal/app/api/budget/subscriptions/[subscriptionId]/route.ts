import {
  deleteSubscription,
  saveSubscription,
  settleRenewal,
} from '@/lib/budget/edit';
import { ownerChange } from '@/lib/budget/routes';

export const dynamic = 'force-dynamic';

type Params = { params: { subscriptionId: string } };

/** Changes a subscription; same fields as adding one, plus `active`. */
export async function PUT(request: Request, { params }: Params) {
  const body = await request.json().catch(() => ({}));
  return ownerChange(body, (user, companyId) =>
    saveSubscription(user, companyId, params.subscriptionId, body),
  );
}

/**
 * What happened on its renewal date:
 * `{ companyId, action: 'renewed' | 'skipped' | 'stopped', amount?, on?,
 * bill?, view }`.
 */
export async function POST(request: Request, { params }: Params) {
  const body = await request.json().catch(() => ({}));
  return ownerChange(body, (user, companyId) =>
    settleRenewal(user, companyId, params.subscriptionId, body),
  );
}

/** Deletes a subscription: `?companyId=&period=&at=`. Its renewals stay. */
export async function DELETE(request: Request, { params }: Params) {
  const q = new URL(request.url).searchParams;
  return ownerChange(
    {
      companyId: q.get('companyId'),
      view: { period: q.get('period'), at: q.get('at') },
    },
    (user, companyId) =>
      deleteSubscription(user, companyId, params.subscriptionId),
  );
}
