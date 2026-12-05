import { randomUUID } from 'crypto';
import { ObjectId } from 'mongodb';

import { getMongoDb } from '@/lib/db/mongoose';
import { db } from '@/lib/mongodb/db-client';
import type { SessionUser } from '@/lib/permissions/server';
import { requireCompanyPermission } from '@/lib/workspace/server';
import { MEMBER_STATUS } from '@/models/workspace';

import {
  addDays,
  clampPayDay,
  isDay,
  longDay,
  mondayOnOrAfter,
  nextPeriod,
  payForPeriod,
  periodLabel,
  periodsBetween,
  rateOn,
  shortDay,
  todayIst,
} from './schedule';
import {
  CYCLE_LABEL,
  CYCLE_PER,
  formatAmount,
  LINE_KINDS,
  LINE_LABEL,
  LINE_SIGN,
  type LineKind,
  type LogEntry,
  METHOD_LABEL,
  PAY_CYCLES,
  PAY_METHODS,
  type PayCycle,
  type PaymentKind,
  type PaymentLine,
  type PaymentStatus,
  type PaymentsView,
  type PaymentView,
  type PayMethod,
  type PayRate,
  type PaySetupView,
  type PersonPayView,
  signedAmount,
} from './types';

/*
 * Payments in MongoDB (see ./types for what each holds):
 *   PayProfile  { companyId, userId } is unique
 *   Payment     { companyId, key } is unique: `pay:<userId>:<periodStart>`
 *               for pay periods, `trial:<onboardingId>` for trial pay
 *
 * Payments are made when the Payments tab is opened, for pay dates up to
 * AHEAD_DAYS away, from the day pay was set up (trackFrom). A due payment
 * follows the set-up when it changes; a paid or skipped one stays as it was.
 */

const AHEAD_DAYS = 35;
/** Trial pay decided this long ago or less still shows up to be paid. */
const TRIAL_RECENT_DAYS = 21;
const HISTORY_DAYS = 400;

export class PaymentError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

interface ProfileDoc {
  _id: ObjectId;
  companyId: string;
  userId: string;
  paid: boolean;
  cycle: PayCycle;
  payDay: number;
  startDate: string;
  endDate: string | null;
  rates: PayRate[];
  currency: string;
  method: PayMethod | null;
  note: string | null;
  trackFrom: string;
  log: LogEntry[];
  createdAt: string;
  updatedAt: string;
  updatedById: string;
}

interface PaymentDoc {
  _id: ObjectId;
  companyId: string;
  key: string;
  kind: PaymentKind;
  userId: string | null;
  name: string;
  label: string;
  periodStart: string | null;
  periodEnd: string | null;
  dueOn: string;
  currency: string;
  base: number;
  baseNote: string | null;
  lines: PaymentLine[];
  total: number;
  status: PaymentStatus;
  paid: {
    on: string;
    method: PayMethod | null;
    reference: string | null;
    byUserId: string;
    byName: string | null;
    at: string;
  } | null;
  skipped: {
    reason: string;
    byUserId: string;
    byName: string | null;
    at: string;
  } | null;
  /** For trial pay: the onboarding record it came from. */
  onboardingId?: string | null;
  log: LogEntry[];
  createdAt: string;
  updatedAt: string;
}

let indexed = false;

async function collections() {
  const mongo = await getMongoDb();
  const profiles = mongo.collection<ProfileDoc>('PayProfile');
  const payments = mongo.collection<PaymentDoc>('Payment');
  if (!indexed) {
    indexed = true;
    await Promise.all([
      profiles.createIndex({ companyId: 1, userId: 1 }, { unique: true }),
      payments.createIndex({ companyId: 1, key: 1 }, { unique: true }),
      payments.createIndex({ companyId: 1, status: 1, dueOn: 1 }),
    ]).catch((e) => {
      indexed = false;
      console.error('Payment indexes', e);
    });
  }
  return { profiles, payments };
}

const nowIso = () => new Date().toISOString();

const logEntry = (actor: SessionUser | null, text: string): LogEntry => ({
  at: nowIso(),
  byUserId: actor?.id ?? null,
  byName: actor?.name ?? null,
  text,
});

/* --------------------------------- access --------------------------------- */

/** The signed-in person, if they hold `permission` in the company. */
export async function requirePayments(
  companyId: string | null | undefined,
  permission: 'payments:read' | 'payments:edit',
) {
  // Personal spaces don't grant payments, so they are refused here too.
  const guard = await requireCompanyPermission(companyId, permission);
  if (guard.response) return { response: guard.response, actor: null };
  return { response: null, actor: guard.user as SessionUser };
}

async function canEdit(actor: SessionUser, companyId: string) {
  const guard = await requireCompanyPermission(companyId, 'payments:edit');
  return !guard.response && !!actor;
}

/* ------------------------------- people list ------------------------------ */

interface Person {
  userId: string;
  name: string;
  avatar: string | null;
  title: string | null;
  isOwner: boolean;
}

async function companyPeople(companyId: string): Promise<Person[]> {
  const members = await db.companyMember.findMany({
    where: { companyId, status: MEMBER_STATUS.ACTIVE },
  });
  const ids = Array.from(new Set(members.map((m: any) => m.userId)));
  const users = ids.length
    ? await db.user.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          name: true,
          avatar: true,
          positionTitle: true,
          status: true,
          isTestAccount: true,
          demoSeed: true,
        },
      })
    : [];
  const byId = new Map(users.map((u: any) => [u.id, u]));
  return members
    .map((m: any) => {
      const u: any = byId.get(m.userId);
      if (!u || (u.status && u.status !== 'ACTIVE')) return null;
      if (u.isTestAccount || u.demoSeed) return null;
      return {
        userId: m.userId,
        name: u.name || 'Unnamed',
        avatar: u.avatar ?? null,
        title: m.title || u.positionTitle || null,
        isOwner: (m.roleKeys ?? []).includes('owner'),
      } satisfies Person;
    })
    .filter(Boolean)
    .sort((a: Person, b: Person) => a.name.localeCompare(b.name)) as Person[];
}

async function avatarsFor(userIds: string[]) {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (!ids.length) return new Map<string, string | null>();
  const users = await db.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, avatar: true },
  });
  return new Map<string, string | null>(
    users.map((u: any) => [u.id, u.avatar ?? null]),
  );
}

/* ------------------------------ making payments --------------------------- */

const totalOf = (base: number, lines: PaymentLine[]) =>
  Math.round(base + lines.reduce((s, l) => s + l.amount, 0));

/**
 * Makes the due payments for every Paid person's pay dates up to AHEAD_DAYS
 * ahead, and brings due ones in line with any change to their set-up.
 */
async function syncSalaries(companyId: string, people: Person[]) {
  const { profiles, payments } = await collections();
  const today = todayIst();
  const until = addDays(today, AHEAD_DAYS);
  const list = await profiles.find({ companyId }).toArray();
  const names = new Map(people.map((p) => [p.userId, p.name]));

  const due = await payments
    .find({ companyId, kind: 'SALARY', status: 'DUE' })
    .toArray();
  const wanted = new Set<string>();
  const at = nowIso();

  for (const profile of list) {
    if (!profile.paid || !profile.rates.length) continue;
    const name = names.get(profile.userId);
    // Someone who left the company keeps what is already made, nothing new.
    if (!name) {
      for (const d of due) if (d.userId === profile.userId) wanted.add(d.key);
      continue;
    }
    const periods = periodsBetween(profile, profile.trackFrom, until);
    for (const p of periods) {
      const key = `pay:${profile.userId}:${p.start}`;
      wanted.add(key);
      const pay = payForPeriod(profile, p);
      const existing = due.find((d) => d.key === key);
      const label = periodLabel(profile.cycle, p);
      if (existing) {
        if (
          existing.base !== pay.amount ||
          existing.dueOn !== p.dueOn ||
          existing.baseNote !== pay.note ||
          existing.label !== label ||
          existing.periodEnd !== p.end
        ) {
          await payments.updateOne(
            { _id: existing._id, status: 'DUE' },
            {
              $set: {
                base: pay.amount,
                baseNote: pay.note,
                dueOn: p.dueOn,
                label,
                periodEnd: p.end,
                total: totalOf(pay.amount, existing.lines),
                updatedAt: at,
              },
            },
          );
        }
        continue;
      }
      await payments.updateOne(
        { companyId, key },
        {
          $setOnInsert: {
            companyId,
            key,
            kind: 'SALARY',
            userId: profile.userId,
            name,
            label,
            periodStart: p.start,
            periodEnd: p.end,
            dueOn: p.dueOn,
            currency: profile.currency,
            base: pay.amount,
            baseNote: pay.note,
            lines: [],
            total: pay.amount,
            status: 'DUE',
            paid: null,
            skipped: null,
            log: [
              {
                at,
                byUserId: null,
                byName: null,
                text: 'Made from the pay set-up',
              },
            ],
            createdAt: at,
            updatedAt: at,
          } satisfies Omit<PaymentDoc, '_id'>,
        },
        { upsert: true },
      );
    }
  }

  // Due pay periods that no longer apply (made Unpaid, an earlier last day):
  // dropped, unless someone changed them, then kept at nothing.
  for (const d of due) {
    if (wanted.has(d.key)) continue;
    if (!d.lines.length)
      await payments.deleteOne({ _id: d._id, status: 'DUE' });
    else if (d.base !== 0)
      await payments.updateOne(
        { _id: d._id, status: 'DUE' },
        {
          $set: {
            base: 0,
            baseNote: 'no longer in their pay set-up',
            total: totalOf(0, d.lines),
            updatedAt: at,
          },
        },
      );
  }
}

/**
 * Trial pay from onboarding: owed once a trial is decided (the full trial
 * pay when it passes, the prorated half when it is ended), paid the first
 * Monday on or after the decision.
 */
async function syncTrialPay(companyId: string) {
  const { payments } = await collections();
  const since = addDays(todayIst(), -TRIAL_RECENT_DAYS);
  const hires = await db.onboarding.findMany({ where: { companyId } });
  const at = nowIso();
  for (const hire of hires as any[]) {
    const decision = hire.decision;
    if (!decision?.at || !(decision.trialPayDue > 0)) continue;
    const decidedOn = new Date(Date.parse(decision.at) + 5.5 * 3600000)
      .toISOString()
      .slice(0, 10);
    const key = `trial:${hire.id}`;
    const amount = Math.round(decision.trialPayDue);
    const note =
      decision.outcome === 'REJECTED' &&
      typeof decision.daysWorked === 'number' &&
      decision.trialWorkingDays
        ? `trial ended: for ${decision.daysWorked} of ${decision.trialWorkingDays} working days`
        : decision.outcome === 'ACCEPTED'
          ? 'trial passed'
          : 'trial ended';
    const existing = await payments.findOne({ companyId, key });
    if (existing) {
      if (existing.status === 'DUE' && existing.base !== amount)
        await payments.updateOne(
          { _id: existing._id, status: 'DUE' },
          {
            $set: {
              base: amount,
              baseNote: note,
              total: totalOf(amount, existing.lines),
              updatedAt: at,
            },
          },
        );
      continue;
    }
    if (decidedOn < since) continue;
    const doc: Omit<PaymentDoc, '_id'> = {
      companyId,
      key,
      kind: 'TRIAL',
      userId: hire.userId ?? null,
      name: hire.details?.preferredName || hire.name,
      label: 'Trial pay',
      periodStart: hire.trialStartsOn ?? null,
      periodEnd: hire.trialEndsOn ?? null,
      dueOn: mondayOnOrAfter(decidedOn),
      currency: hire.trialPay?.currency || hire.terms?.currency || 'INR',
      base: amount,
      baseNote: note,
      lines: [],
      total: amount,
      status: 'DUE',
      paid: null,
      skipped: null,
      onboardingId: hire.id,
      log: [{ at, byUserId: null, byName: null, text: 'Made from onboarding' }],
      createdAt: at,
      updatedAt: at,
    };
    await payments.updateOne(
      { companyId, key },
      { $setOnInsert: doc },
      { upsert: true },
    );
  }
}

/* ---------------------------------- views --------------------------------- */

function setupView(p: ProfileDoc, today: string): PaySetupView {
  return {
    paid: p.paid,
    cycle: p.cycle,
    payDay: p.payDay,
    startDate: p.startDate,
    endDate: p.endDate,
    rates: p.rates,
    currency: p.currency,
    method: p.method,
    note: p.note,
    trackFrom: p.trackFrom,
    amount: rateOn(p.rates, today),
    log: [...(p.log ?? [])].reverse(),
    updatedAt: p.updatedAt ?? null,
  };
}

function paymentView(
  d: PaymentDoc,
  avatars: Map<string, string | null>,
): PaymentView {
  return {
    id: d._id.toString(),
    kind: d.kind,
    userId: d.userId,
    name: d.name,
    avatar: d.userId ? (avatars.get(d.userId) ?? null) : null,
    label: d.label,
    periodStart: d.periodStart,
    periodEnd: d.periodEnd,
    dueOn: d.dueOn,
    currency: d.currency,
    base: d.base,
    baseNote: d.baseNote,
    lines: d.lines ?? [],
    total: d.total,
    status: d.status,
    paid: d.paid
      ? {
          on: d.paid.on,
          method: d.paid.method,
          reference: d.paid.reference,
          byName: d.paid.byName,
        }
      : null,
    skipped: d.skipped
      ? { reason: d.skipped.reason, byName: d.skipped.byName }
      : null,
    log: [...(d.log ?? [])].reverse(),
  };
}

/** Pay found in someone's onboarding, to fill in their set-up. */
async function suggestions(companyId: string) {
  const hires = await db.onboarding.findMany({ where: { companyId } });
  const out = new Map<string, PersonPayView['suggestion']>();
  for (const h of hires as any[]) {
    if (!h.userId || h.step === 'ENDED') continue;
    if (h.offer?.monthlyPay > 0)
      out.set(h.userId, {
        amount: h.offer.monthlyPay,
        currency: h.offer.currency || 'INR',
        startDate: h.offer.joiningDate || todayIst(),
        from: 'offer',
      });
    else if (h.terms?.monthlyPay > 0 && !out.has(h.userId))
      out.set(h.userId, {
        amount: h.terms.monthlyPay,
        currency: h.terms.currency || 'INR',
        startDate: h.trialEndsOn ? addDays(h.trialEndsOn, 1) : todayIst(),
        from: 'terms',
      });
  }
  return out;
}

export async function paymentsView(
  actor: SessionUser,
  companyId: string,
): Promise<PaymentsView> {
  const today = todayIst();
  const people = await companyPeople(companyId);
  await syncSalaries(companyId, people);
  await syncTrialPay(companyId);

  const { profiles, payments } = await collections();
  const [list, upcomingDocs, historyDocs, hints] = await Promise.all([
    profiles.find({ companyId }).toArray(),
    payments
      .find({
        companyId,
        status: 'DUE',
        dueOn: { $lte: addDays(today, AHEAD_DAYS) },
      })
      .sort({ dueOn: 1, name: 1 })
      .toArray(),
    payments
      .find({
        companyId,
        status: { $in: ['PAID', 'SKIPPED'] },
        dueOn: { $gte: addDays(today, -HISTORY_DAYS) },
      })
      .sort({ dueOn: -1, name: 1 })
      .limit(500)
      .toArray(),
    suggestions(companyId),
  ]);
  const byUser = new Map(list.map((p) => [p.userId, p]));
  const avatars = await avatarsFor([
    ...upcomingDocs.map((d) => d.userId ?? ''),
    ...historyDocs.map((d) => d.userId ?? ''),
  ]);
  const dueByKey = new Map(upcomingDocs.map((d) => [d.key, d]));

  const peopleView: PersonPayView[] = people.map((p) => {
    const profile = byUser.get(p.userId);
    let next: PersonPayView['next'] = null;
    if (profile?.paid && profile.rates.length) {
      const period = nextPeriod(profile, today);
      if (period) {
        const made = dueByKey.get(`pay:${p.userId}:${period.start}`);
        next = {
          dueOn: period.dueOn,
          amount: made ? made.total : payForPeriod(profile, period).amount,
          currency: profile.currency,
        };
      }
    }
    return {
      ...p,
      setup: profile ? setupView(profile, today) : null,
      next,
      suggestion: profile?.paid ? null : (hints.get(p.userId) ?? null),
    };
  });

  return {
    today,
    companyId,
    canEdit: await canEdit(actor, companyId),
    people: peopleView,
    upcoming: upcomingDocs.map((d) => paymentView(d, avatars)),
    history: historyDocs.map((d) => paymentView(d, avatars)),
  };
}

/* --------------------------------- set-up --------------------------------- */

const asText = (v: unknown, max = 500) =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

const asAmount = (v: unknown) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= 100_000_000 ? n : null;
};

/**
 * Saves someone's pay set-up. `effectiveFrom` dates a new amount: pay
 * periods before it keep the old one. Body:
 * `{ userId, paid, amount?, cycle?, payDay?, startDate?, endDate?, method?,
 *    note?, effectiveFrom? }`.
 */
export async function saveSetup(
  actor: SessionUser,
  companyId: string,
  body: Record<string, unknown>,
) {
  const userId = asText(body.userId, 64);
  if (!userId) throw new PaymentError(400, 'Pick a person.');
  const people = await companyPeople(companyId);
  const person = people.find((p) => p.userId === userId);
  if (!person) throw new PaymentError(404, 'They are not in this company.');

  const { profiles } = await collections();
  const existing = await profiles.findOne({ companyId, userId });
  const today = todayIst();
  const paid = body.paid === true;
  const log: LogEntry[] = [];

  if (!paid) {
    if (!existing) {
      // Unpaid is the default: nothing to keep, but note the choice.
      await profiles.insertOne({
        _id: new ObjectId(),
        companyId,
        userId,
        paid: false,
        cycle: 'MONTHLY',
        payDay: 1,
        startDate: today,
        endDate: null,
        rates: [],
        currency: 'INR',
        method: null,
        note: asText(body.note),
        trackFrom: today,
        log: [logEntry(actor, 'Set as Unpaid')],
        createdAt: nowIso(),
        updatedAt: nowIso(),
        updatedById: actor.id,
      });
    } else if (existing.paid) {
      await profiles.updateOne(
        { _id: existing._id },
        {
          $set: { paid: false, updatedAt: nowIso(), updatedById: actor.id },
          $push: { log: logEntry(actor, 'Set as Unpaid: no more pay dates') },
        },
      );
    }
    return;
  }

  const amount = asAmount(body.amount);
  if (amount === null || amount <= 0)
    throw new PaymentError(400, 'Enter how much they are paid.');
  const cycle = PAY_CYCLES.includes(body.cycle as PayCycle)
    ? (body.cycle as PayCycle)
    : 'MONTHLY';
  const payDay = clampPayDay(body.payDay ?? 1);
  const startDate = isDay(body.startDate) ? body.startDate : today;
  const endDate = isDay(body.endDate) ? body.endDate : null;
  if (endDate && endDate < startDate)
    throw new PaymentError(400, 'The last day is before the first day.');
  const method = PAY_METHODS.includes(body.method as PayMethod)
    ? (body.method as PayMethod)
    : null;
  const note = asText(body.note);
  const currency = 'INR';
  const money = (n: number) => formatAmount(n, currency);

  if (!existing || !existing.rates.length) {
    const rates = [{ amount, from: startDate }];
    log.push(
      logEntry(
        actor,
        `Set as Paid: ${money(amount)} ${CYCLE_PER[cycle]} from ${shortDay(startDate, true)}`,
      ),
    );
    const doc = {
      paid: true,
      cycle,
      payDay,
      startDate,
      endDate,
      rates,
      currency,
      method,
      note,
      // Pay dates are listed from today, so earlier months already paid
      // by hand don't show up as owed.
      trackFrom:
        existing?.trackFrom && existing.paid ? existing.trackFrom : today,
      updatedAt: nowIso(),
      updatedById: actor.id,
    };
    if (existing)
      await profiles.updateOne(
        { _id: existing._id },
        { $set: doc, $push: { log: { $each: log } } },
      );
    else
      await profiles.insertOne({
        _id: new ObjectId(),
        companyId,
        userId,
        ...doc,
        log,
        createdAt: nowIso(),
      });
    return;
  }

  // An existing set-up: note each change.
  let rates = [...existing.rates];
  const current = rateOn(rates, today);
  if (amount !== current) {
    const from = isDay(body.effectiveFrom) ? body.effectiveFrom : today;
    rates = rates.filter((r) => r.from < from);
    rates.push({ amount, from });
    rates.sort((a, b) => a.from.localeCompare(b.from));
    log.push(
      logEntry(
        actor,
        `Pay changed from ${money(current)} to ${money(amount)} ${CYCLE_PER[cycle]}, from ${shortDay(from, true)}`,
      ),
    );
  }
  // The first rate always starts with their first day.
  if (rates[0] && rates[0].from !== startDate && rates[0].from > startDate)
    rates[0] = { ...rates[0], from: startDate };
  if (!existing.paid) log.push(logEntry(actor, 'Set as Paid again'));
  if (cycle !== existing.cycle)
    log.push(logEntry(actor, `Now paid ${CYCLE_LABEL[cycle].toLowerCase()}`));
  if (cycle === 'MONTHLY' && payDay !== existing.payDay)
    log.push(logEntry(actor, `Pay day moved to the ${payDay}`));
  if (startDate !== existing.startDate)
    log.push(logEntry(actor, `First day set to ${shortDay(startDate, true)}`));
  if (endDate !== existing.endDate)
    log.push(
      logEntry(
        actor,
        endDate
          ? `Last paid day set to ${shortDay(endDate, true)}`
          : 'Last paid day taken off',
      ),
    );
  if (method !== existing.method)
    log.push(
      logEntry(actor, `Paid by ${method ? METHOD_LABEL[method] : 'not set'}`),
    );

  await profiles.updateOne(
    { _id: existing._id },
    {
      $set: {
        paid: true,
        cycle,
        payDay,
        startDate,
        endDate,
        rates,
        method,
        note,
        trackFrom: existing.paid ? existing.trackFrom : today,
        updatedAt: nowIso(),
        updatedById: actor.id,
      },
      ...(log.length ? { $push: { log: { $each: log } } } : {}),
    },
  );
}

/* --------------------------------- actions -------------------------------- */

async function loadPayment(companyId: string, paymentId: string) {
  if (!ObjectId.isValid(paymentId))
    throw new PaymentError(404, 'Payment not found.');
  const { payments } = await collections();
  const doc = await payments.findOne({
    _id: new ObjectId(paymentId),
    companyId,
  });
  if (!doc) throw new PaymentError(404, 'Payment not found.');
  return doc;
}

export async function companyOfPayment(paymentId: string) {
  if (!ObjectId.isValid(paymentId)) return null;
  const { payments } = await collections();
  const doc = await payments.findOne(
    { _id: new ObjectId(paymentId) },
    { projection: { companyId: 1 } },
  );
  return doc?.companyId ?? null;
}

function paidFields(actor: SessionUser, body: Record<string, unknown>) {
  const method = PAY_METHODS.includes(body.method as PayMethod)
    ? (body.method as PayMethod)
    : null;
  const on = isDay(body.paidOn) ? body.paidOn : todayIst();
  if (on > todayIst())
    throw new PaymentError(400, 'The day it was paid can’t be in the future.');
  return {
    on,
    method,
    reference: asText(body.reference, 120),
    byUserId: actor.id,
    byName: actor.name ?? null,
    at: nowIso(),
  };
}

const paidText = (
  p: ReturnType<typeof paidFields>,
  total: number,
  currency: string,
) =>
  `Marked paid: ${formatAmount(total, currency)}${p.method ? ` by ${METHOD_LABEL[p.method]}` : ''}${p.reference ? ` (ref ${p.reference})` : ''} on ${longDay(p.on)}`;

/**
 * One change to one payment. `action` is one of:
 *   pay       { method?, reference?, paidOn? }
 *   unpay     back to due (a mistake)
 *   skip      { reason }: not paid this time
 *   unskip
 *   addLine   { kind, amount, reason }: a bonus, deduction, offset…
 *   removeLine { lineId }
 */
export async function changePayment(
  actor: SessionUser,
  companyId: string,
  paymentId: string,
  body: Record<string, unknown>,
) {
  const { payments } = await collections();
  const doc = await loadPayment(companyId, paymentId);
  const at = nowIso();
  const money = (n: number) => formatAmount(n, doc.currency);
  const action = body.action;

  if (action === 'pay') {
    if (doc.status !== 'DUE')
      throw new PaymentError(409, 'This payment is not due.');
    const paid = paidFields(actor, body);
    await payments.updateOne(
      { _id: doc._id, status: 'DUE' },
      {
        $set: { status: 'PAID', paid, updatedAt: at },
        $push: {
          log: logEntry(actor, paidText(paid, doc.total, doc.currency)),
        },
      },
    );
  } else if (action === 'unpay') {
    if (doc.status !== 'PAID')
      throw new PaymentError(409, 'This payment is not marked paid.');
    await payments.updateOne(
      { _id: doc._id, status: 'PAID' },
      {
        $set: { status: 'DUE', paid: null, updatedAt: at },
        $push: { log: logEntry(actor, 'Marked not paid yet') },
      },
    );
  } else if (action === 'skip') {
    if (doc.status !== 'DUE')
      throw new PaymentError(409, 'This payment is not due.');
    const reason = asText(body.reason, 300);
    if (!reason) throw new PaymentError(400, 'Say why it is skipped.');
    await payments.updateOne(
      { _id: doc._id, status: 'DUE' },
      {
        $set: {
          status: 'SKIPPED',
          skipped: {
            reason,
            byUserId: actor.id,
            byName: actor.name ?? null,
            at,
          },
          updatedAt: at,
        },
        $push: { log: logEntry(actor, `Skipped: ${reason}`) },
      },
    );
  } else if (action === 'unskip') {
    if (doc.status !== 'SKIPPED')
      throw new PaymentError(409, 'This payment is not skipped.');
    await payments.updateOne(
      { _id: doc._id, status: 'SKIPPED' },
      {
        $set: { status: 'DUE', skipped: null, updatedAt: at },
        $push: { log: logEntry(actor, 'Back to due') },
      },
    );
  } else if (action === 'addLine') {
    if (doc.status !== 'DUE')
      throw new PaymentError(409, 'Only a payment not paid yet can change.');
    const kind = LINE_KINDS.includes(body.kind as LineKind)
      ? (body.kind as LineKind)
      : null;
    if (!kind) throw new PaymentError(400, 'Pick what kind of change it is.');
    const raw = Math.round(Number(body.amount));
    if (!Number.isFinite(raw) || raw === 0 || Math.abs(raw) > 100_000_000)
      throw new PaymentError(400, 'Enter the amount.');
    const sign = LINE_SIGN[kind];
    const amount = sign === 0 ? raw : sign * Math.abs(raw);
    const reason = asText(body.reason, 300);
    if (!reason) throw new PaymentError(400, 'Add a short reason.');
    const line: PaymentLine = {
      id: randomUUID(),
      kind,
      amount,
      reason,
      byUserId: actor.id,
      at,
    };
    const lines = [...doc.lines, line];
    const total = totalOf(doc.base, lines);
    if (total < 0)
      throw new PaymentError(400, `That takes the payment below ${money(0)}.`);
    await payments.updateOne(
      { _id: doc._id, status: 'DUE' },
      {
        $set: { lines, total, updatedAt: at },
        $push: {
          log: logEntry(
            actor,
            `${LINE_LABEL[kind]} ${signedAmount(amount, doc.currency)}: ${reason}`,
          ),
        },
      },
    );
  } else if (action === 'removeLine') {
    if (doc.status !== 'DUE')
      throw new PaymentError(409, 'Only a payment not paid yet can change.');
    const line = doc.lines.find((l) => l.id === body.lineId);
    if (!line) throw new PaymentError(404, 'That change is already gone.');
    const lines = doc.lines.filter((l) => l.id !== line.id);
    const total = totalOf(doc.base, lines);
    await payments.updateOne(
      { _id: doc._id, status: 'DUE' },
      {
        $set: { lines, total, updatedAt: at },
        $push: {
          log: logEntry(
            actor,
            `Took off ${LINE_LABEL[line.kind].toLowerCase()} ${signedAmount(line.amount, doc.currency)}`,
          ),
        },
      },
    );
  } else {
    throw new PaymentError(400, 'Unknown change.');
  }
}

/** Marks every due payment of one pay date paid. Returns how many. */
export async function payAll(
  actor: SessionUser,
  companyId: string,
  body: Record<string, unknown>,
) {
  if (!isDay(body.dueOn)) throw new PaymentError(400, 'Pick a pay date.');
  const { payments } = await collections();
  const due = await payments
    .find({ companyId, status: 'DUE', dueOn: body.dueOn })
    .toArray();
  if (!due.length) throw new PaymentError(409, 'Nothing is due that day.');
  const paid = paidFields(actor, body);
  let count = 0;
  for (const d of due) {
    const res = await payments.updateOne(
      { _id: d._id, status: 'DUE' },
      {
        $set: { status: 'PAID', paid, updatedAt: paid.at },
        $push: { log: logEntry(actor, paidText(paid, d.total, d.currency)) },
      },
    );
    count += res.modifiedCount;
  }
  return count;
}

/** Turns a thrown error into a response body and status. */
export function paymentFailure(e: unknown) {
  if (e instanceof PaymentError) return { status: e.status, error: e.message };
  console.error('Payments', e);
  return { status: 500, error: 'Something went wrong with payments.' };
}
