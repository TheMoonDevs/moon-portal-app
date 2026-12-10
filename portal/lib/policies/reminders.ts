import { getMongoDb } from '@/lib/db/mongoose';
import { db } from '@/lib/mongodb/db-client';
import { ensureNotificationsReset } from '@/lib/notifications/server';
import { sendPushToUsers } from '@/lib/push/server';
import { NotificationType } from '@/models/shared/enums';
import { COMPANY_STATUS, MEMBER_STATUS } from '@/models/workspace';

import { loadPolicies } from './store';

/*
 * "Look over the holidays" reminders (/api/cron/policies, daily):
 * - In January (from the 2nd), everyone in a company gets one for the new
 *   year's holidays.
 * - A new joiner gets one in their first month, from their third day.
 * Each is sent once per person, company and year (or join), kept in
 * PolicyReminder { _id: "<userId>:<companyId>:<year | joined>" }. A
 * company that hid its leave policy sends none.
 */

const DAY = 24 * 60 * 60 * 1000;

/** Today in India, where the portal's companies run their days. */
const istToday = (now: Date) =>
  new Date(now.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

export async function runPolicyReminders(now = new Date(), dryRun = false) {
  const today = istToday(now);
  const year = today.slice(0, 4);
  const january = today.slice(5, 7) === '01' && today.slice(8) >= '02';

  const companies: Array<{
    id: string;
    name: string;
    slug?: string | null;
    isPersonal?: boolean;
  }> = await db.company.findMany({
    where: { status: COMPANY_STATUS.ACTIVE },
  });
  const mongo = await getMongoDb();
  const sent = mongo.collection<{ _id: string; at: string }>('PolicyReminder');
  const out: { userId: string; companyId: string; why: string }[] = [];

  for (const company of companies.filter((c) => !c.isPersonal)) {
    const { leave } = await loadPolicies(company.id);
    if (leave.hidden) continue;
    const members: Array<{
      userId: string;
      joinedAt?: string | Date | null;
      createdAt?: string | Date | null;
    }> = await db.companyMember.findMany({
      where: { companyId: company.id, status: MEMBER_STATUS.ACTIVE },
    });
    for (const m of members) {
      const joined = new Date(String(m.joinedAt ?? m.createdAt ?? ''));
      const age = Number.isNaN(joined.getTime())
        ? null
        : (now.getTime() - joined.getTime()) / DAY;
      const newJoiner = age !== null && age >= 2 && age <= 30;
      const why = january ? year : newJoiner ? 'joined' : null;
      if (!why) continue;
      const key = `${m.userId}:${company.id}:${why}`;
      if (await sent.findOne({ _id: key })) continue;
      out.push({ userId: m.userId, companyId: company.id, why });
      if (dryRun) continue;
      await sent.insertOne({ _id: key, at: now.toISOString() });
      const link = `/policies/${company.slug || company.id}/leave#holidays`;
      const title =
        why === 'joined'
          ? 'Take a look at the holidays'
          : `The ${year} holidays are up`;
      const body =
        why === 'joined'
          ? 'Read the holiday & leave policy and plan your year.'
          : 'Look over this year’s holidays and plan ahead.';
      await ensureNotificationsReset();
      const at = new Date();
      await db.notification.create({
        data: {
          userId: m.userId,
          title,
          description: `${body} · ${company.name}`,
          matchId: company.id,
          matchType: 'Policy',
          notificationType: NotificationType.SELF_GENERATED,
          notificationData: {
            kind: 'policy',
            actions: [
              {
                title: 'See the holidays',
                trigger_type: 'link',
                trigger: link,
              },
            ],
          },
          isRead: false,
          createdAt: at,
          updatedAt: at,
        },
      });
      await sendPushToUsers([m.userId], {
        title,
        body,
        url: link,
        tag: `policy-${company.id}-${why}`,
      }).catch((e) => console.error('[policies] push', e));
    }
  }
  return { today, sent: out.length, reminders: out };
}
