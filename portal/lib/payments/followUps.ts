import { moveTask } from '@/lib/daywork/server';
import { db } from '@/lib/mongodb/db-client';
import { ensureNotificationsReset } from '@/lib/notifications/server';
import { sendPushToUsers } from '@/lib/push/server';
import { NotificationType } from '@/models/shared/enums';
import {
  OPEN_TASK_STATUSES,
  type Task,
  TASK_SIZE,
  TASK_STATUS,
  type WorkPoint,
} from '@/models/workspace';

import { longDay } from './schedule';
import {
  type ClaimDoc,
  collections,
  companyOwners,
  mondayTaskUser,
  nowIso,
  type PaymentDoc,
  type Person,
} from './store';
import { formatAmount, MONDAY_KINDS } from './types';

/*
 * What happens around payments without anyone pressing a button:
 *   - each Monday with claims, trial pay or one-off payments gets one task
 *     for the company owner (the first owner, or the one picked in
 *     Payments), due that Monday, listing who to pay. It is done once all
 *     of them are marked paid (or skipped).
 *   - the person is told when they are paid; owners when a claim comes in;
 *     the person when their claim is approved or declined.
 * None of these throw: the payment itself matters more.
 */

export const ADMIN_PAYMENTS_URL = '/admin?tab=payments';
export const MY_PAY_URL = '/user?tab=pay';

/* -------------------------------- notifying ------------------------------- */

/** A notification in the portal and a push, to each of these people. */
export async function notify(
  userIds: string[],
  message: {
    title: string;
    body: string;
    url: string;
    matchId: string;
    matchType: string;
    tag?: string;
  },
) {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (!ids.length) return;
  try {
    await ensureNotificationsReset();
    const now = new Date();
    await db.notification.createMany({
      data: ids.map((userId) => ({
        userId,
        title: message.title,
        description: message.body,
        matchId: message.matchId,
        matchType: message.matchType,
        notificationType: NotificationType.SELF_GENERATED,
        notificationData: {
          kind: 'payments',
          actions: [
            { title: 'Open', trigger_type: 'link', trigger: message.url },
          ],
        },
        isRead: false,
        createdAt: now,
        updatedAt: now,
      })),
    });
    await sendPushToUsers(ids, {
      title: message.title,
      body: message.body,
      url: message.url,
      tag: message.tag,
    });
  } catch (e) {
    console.error('[payments] notify', e);
  }
}

/** Tells the person they were paid. */
export async function notifyPaid(p: PaymentDoc) {
  if (!p.userId) return;
  await notify([p.userId], {
    title: `You were paid ${formatAmount(p.total, p.currency)}`,
    body: p.label,
    url: MY_PAY_URL,
    matchId: p._id.toString(),
    matchType: 'Payment',
    tag: `payment-${p._id.toString()}`,
  });
}

/** Tells the owners a claim came in. */
export async function notifyNewClaim(c: ClaimDoc) {
  const owners = await companyOwners(c.companyId);
  await notify(
    owners.map((o) => o.userId).filter((id) => id !== c.userId),
    {
      title: `${c.name} asks for ${formatAmount(c.amount, c.currency)}`,
      body: c.title,
      url: `${ADMIN_PAYMENTS_URL}&view=claims`,
      matchId: c._id.toString(),
      matchType: 'PayClaim',
      tag: `claim-${c._id.toString()}`,
    },
  );
}

/** Tells the person what became of their claim. */
export async function notifyClaimDecision(c: ClaimDoc, payOn?: string) {
  const approved = c.status === 'APPROVED';
  await notify([c.userId], {
    title: approved
      ? `Approved: ${formatAmount(c.approvedAmount ?? c.amount, c.currency)}`
      : 'Your claim was declined',
    body: approved
      ? `${c.title}. Paid on ${payOn ? longDay(payOn) : 'Monday'}.${c.approveNote ? ` ${c.approveNote}` : ''}`
      : `${c.title}${c.declineReason ? `: ${c.declineReason}` : ''}`,
    url: MY_PAY_URL,
    matchId: c._id.toString(),
    matchType: 'PayClaim',
    tag: `claim-${c._id.toString()}`,
  });
}

/** Reminds the owners of a pay date, the day before and on the day. */
export async function remindPayDay(
  companyId: string,
  dueOn: string,
  when: 'today' | 'tomorrow',
  due: PaymentDoc[],
) {
  if (!due.length) return;
  const owners = await companyOwners(companyId);
  const total = due.reduce((s, p) => s + p.total, 0);
  await notify(
    owners.map((o) => o.userId),
    {
      title: when === 'today' ? 'Pay day today' : 'Pay day tomorrow',
      body: `${due.length} ${due.length === 1 ? 'payment' : 'payments'}, ${formatAmount(total)}, due ${longDay(dueOn)}`,
      url: ADMIN_PAYMENTS_URL,
      matchId: `${companyId}:${dueOn}`,
      matchType: 'PayDay',
      tag: `payday-${companyId}-${dueOn}`,
    },
  );
}

/* ------------------------------ Monday tasks ------------------------------ */

const coreProjectId = async (companyId: string) => {
  const projects: { id: string; isCore?: boolean }[] =
    await db.project.findMany({
      where: { companyId, status: { notIn: ['ARCHIVED'] } },
      select: { id: true, isCore: true },
    });
  return projects.find((p) => p.isCore)?.id ?? null;
};

/**
 * Puts one Monday's task in step with its payments: made when there is
 * something to pay, listing each one, done when all are paid or skipped.
 */
/**
 * Closed by payments itself ("All paid", or nothing left that Monday), not
 * by a person: the latest thing on it is payments' own.
 */
async function closedByPayments(task: Task) {
  const last: WorkPoint | null = await db.workPoint.findFirst({
    where: { taskId: task.id },
    orderBy: { at: 'desc' },
  });
  return (last?.by ?? 'payments') === 'payments';
}

export async function syncMondayTask(
  companyId: string,
  monday: string,
  people?: Person[],
) {
  try {
    const { payments } = await collections();
    const list = await payments
      .find({ companyId, dueOn: monday, kind: { $in: MONDAY_KINDS } })
      .sort({ name: 1 })
      .toArray();
    const key = `${companyId}:${monday}`;
    const existing: Task | null = await db.task.findFirst({
      where: { paymentsDay: key },
    });
    const live = list.filter((p) => p.status !== 'SKIPPED');
    const due = list.filter((p) => p.status === 'DUE');

    if (!live.length) {
      if (existing && OPEN_TASK_STATUSES.includes(existing.status))
        await moveTask(existing, 'archived', {
          userId: existing.ownerId || existing.createdById,
          by: 'payments',
          note: 'Nothing to pay that Monday any more',
          log: false,
        });
      return;
    }

    const owner = await mondayTaskUser(companyId, people);
    if (!owner) return;
    const total = live.reduce((s, p) => s + p.total, 0);
    const title = `Pay ${live.length} Monday ${live.length === 1 ? 'payment' : 'payments'} (${formatAmount(total)})`;
    const description = [
      ...live.map(
        (p) =>
          `${p.status === 'PAID' ? '✓' : '•'} ${p.name}: ${formatAmount(p.total, p.currency)}, ${p.label}`,
      ),
      '',
      `Mark them paid in Admin > Payments: ${ADMIN_PAYMENTS_URL}`,
    ].join('\n');
    const at = nowIso();

    let task = existing;
    if (!task) {
      task = await db.task.create({
        data: {
          companyId,
          projectId: await coreProjectId(companyId),
          title,
          description,
          size: TASK_SIZE.MINOR,
          status: TASK_STATUS.TODO,
          assigneeIds: [owner.userId],
          ownerId: owner.userId,
          createdById: owner.userId,
          madeBy: 'payments',
          forDate: monday,
          paymentsDay: key,
          createdAt: at,
          updatedAt: at,
        },
      });
      // Two loads at once can both make it; keep the first.
      const copies: Task[] = await db.task.findMany({
        where: { paymentsDay: key },
        orderBy: { id: 'asc' },
      });
      for (const copy of copies.slice(1))
        if (copy.id === task!.id)
          await db.task.delete({ where: { id: copy.id } }).catch(() => null);
      task = copies[0] ?? task;
    } else if (
      task.title !== title ||
      task.description !== description ||
      (OPEN_TASK_STATUSES.includes(task.status) &&
        task.ownerId !== owner.userId)
    ) {
      const open = OPEN_TASK_STATUSES.includes(task.status);
      task = await db.task.update({
        where: { id: task.id },
        data: {
          title,
          description,
          ...(open && task.ownerId !== owner.userId
            ? { ownerId: owner.userId, assigneeIds: [owner.userId] }
            : {}),
          updatedAt: at,
        },
      });
    }
    if (!task) return;

    const open = OPEN_TASK_STATUSES.includes(task.status);
    if (!due.length && open)
      await moveTask(task, 'done', {
        userId: task.ownerId || owner.userId,
        by: 'payments',
        note: 'All paid',
        date: monday,
      });
    else if (due.length && !open && (await closedByPayments(task)))
      // Closed by itself ("All paid"), and now there is something to pay
      // again. One the person closed stays closed (lib/daywork isLocked).
      await moveTask(task, 'todo', {
        userId: task.ownerId || owner.userId,
        by: 'payments',
        note: `${due.length} still to pay`,
        reopen: true,
      });
  } catch (e) {
    console.error('[payments] Monday task', companyId, monday, e);
  }
}

/** Every Monday task from today on, for a company. */
export async function syncMondayTasks(
  companyId: string,
  from: string,
  people?: Person[],
) {
  const { payments } = await collections();
  const days: string[] = await payments.distinct('dueOn', {
    companyId,
    kind: { $in: MONDAY_KINDS },
    dueOn: { $gte: from },
  });
  for (const day of days) await syncMondayTask(companyId, day, people);
}
