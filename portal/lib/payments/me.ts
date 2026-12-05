import { db } from '@/lib/mongodb/db-client';
import { MEMBER_STATUS } from '@/models/workspace';

import { claimView, paymentsOf } from './claims';
import {
  addDays,
  nextPeriod,
  payForPeriod,
  rateOn,
  todayIst,
} from './schedule';
import { collections, type PaymentDoc, paymentView } from './store';
import type { MyPayView } from './types';

/*
 * My pay (/user?tab=pay): what a person is paid in each company, what is
 * coming to them, their claims, and payments of the last year. Only their
 * own; amounts others are paid never show here.
 */

const HISTORY_DAYS = 400;

function myPayment(p: PaymentDoc, companyName: string) {
  // Their own payments, without the owners' working log.
  return { ...paymentView(p, new Map()), log: [], companyName };
}

export async function myPayView(userId: string): Promise<MyPayView> {
  const today = todayIst();
  const members = await db.companyMember.findMany({
    where: { userId, status: MEMBER_STATUS.ACTIVE },
  });
  const ids = Array.from(new Set(members.map((m: any) => m.companyId)));
  const companies = ids.length
    ? await db.company.findMany({ where: { id: { in: ids } } })
    : [];
  const work = (companies as any[])
    .filter((c) => !c.isPersonal)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const names = new Map<string, string>(work.map((c) => [c.id, c.name]));
  const workIds = work.map((c) => c.id as string);

  const { profiles, payments, claims } = await collections();
  const since = addDays(today, -HISTORY_DAYS);
  const [mine, pays, asks] = await Promise.all([
    profiles.find({ userId, companyId: { $in: workIds } }).toArray(),
    payments
      .find({
        userId,
        companyId: { $in: workIds },
        $or: [{ status: 'DUE' }, { dueOn: { $gte: since } }],
      })
      .sort({ dueOn: -1 })
      .limit(300)
      .toArray(),
    claims
      .find({ userId, companyId: { $in: workIds } })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray(),
  ]);
  const byCompany = new Map(mine.map((p) => [p.companyId, p]));
  const claimPayments = await paymentsOf(asks);

  return {
    today,
    companies: work.map((c) => {
      const profile = byCompany.get(c.id);
      let pay: MyPayView['companies'][number]['pay'] = null;
      if (profile?.paid && profile.rates.length) {
        const period = nextPeriod(profile, today);
        const made = period
          ? pays.find(
              (p) =>
                p.key === `pay:${userId}:${period.start}` && p.status === 'DUE',
            )
          : undefined;
        pay = {
          amount: rateOn(profile.rates, today),
          currency: profile.currency,
          cycle: profile.cycle,
          payDay: profile.payDay,
          next: period
            ? {
                dueOn: period.dueOn,
                amount: made
                  ? made.total
                  : payForPeriod(profile, period).amount,
              }
            : null,
        };
      }
      return { companyId: c.id, companyName: c.name, pay };
    }),
    claims: asks.map((c) => ({
      ...claimView(c, claimPayments),
      companyName: names.get(c.companyId) ?? '',
    })),
    payments: pays
      // Due ones only once they are close; paid ones as they were.
      .filter((p) => p.status !== 'DUE' || p.dueOn <= addDays(today, 35))
      .map((p) => myPayment(p, names.get(p.companyId) ?? '')),
  };
}
