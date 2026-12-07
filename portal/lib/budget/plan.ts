import { randomUUID } from 'crypto';

import { db } from '@/lib/mongodb/db-client';
import {
  isDay,
  payForPeriod,
  periodsBetween,
  rateOn,
  todayIst,
} from '@/lib/payments/schedule';
import {
  asText,
  collections as paymentCollections,
  companyPeople,
  logEntry,
  nowIso,
  PaymentError,
  type Person,
} from '@/lib/payments/store';
import { formatAmount } from '@/lib/payments/types';
import type { SessionUser } from '@/lib/permissions/server';
import { JOB_OPENING_STATUS } from '@/models/hiring';

import { setOverPlanRule } from './checks';
import {
  addMonths,
  fyLabel,
  fyStart,
  longMonthName,
  monthEnd,
} from './periods';
import { companyEntries, type Entry, topLevelOf } from './server';
import {
  budgetCollections,
  type CategoryDoc,
  categoryView,
  companyCategories,
  type PlanDoc,
  recordHistory,
} from './store';
import {
  emptyMonths,
  type ForecastPerson,
  hireMonths,
  type PlanLine,
  type PlannedHire,
  type PlanPage,
  type PlanView,
  sumOf,
} from './types';

/*
 * The yearly plan (Budget > Plan), owners only like the rest of Budget.
 *   - A planned amount per top-level category for each month of the
 *     financial year; quarters and the year add up from the months.
 *   - It can start from last year's spending or last year's plan, with a
 *     plus or minus % per category.
 *   - The people forecast is each Paid person's pay through the year (what
 *     was paid or is due, then their pay set-up ahead, raises and last days
 *     included), plus planned hires until the hire's real pay takes over.
 *   - Approving the plan keeps a copy of it as it was; changes after that
 *     are revisions, each logged, so Original, Revised and Actual can be
 *     compared.
 */

const money = (n: number) => formatAmount(n, 'INR');
const MAX_MONTH = 10_000_000_000;

/** Month index in the financial year (0 = April), or -1 outside it. */
export function monthIndex(fy: string, day: string) {
  const i =
    Number(day.slice(0, 4)) * 12 +
    Number(day.slice(5, 7)) -
    (Number(fy.slice(0, 4)) * 12 + 4);
  return i >= 0 && i < 12 ? i : -1;
}

export const isFy = (v: unknown): v is string =>
  isDay(v) && v.slice(5) === '04-01';

/* ------------------------------ people forecast ---------------------------- */

/**
 * Each Paid person's pay over the year, by the month it is paid: payments
 * already made (paid or due) as they are, then pay dates still ahead from
 * their pay set-up. Pay dates already gone with no payment were before the
 * portal kept pay, so they are left out, as they are from what was spent.
 * Rupees only, like the rest of the budget.
 */
async function peopleForecast(
  companyId: string,
  fy: string,
  today: string,
  people: Person[],
) {
  const { profiles, payments } = await paymentCollections();
  const fyEnd = monthEnd(addMonths(fy, 11));
  const [list, made] = await Promise.all([
    profiles.find({ companyId }).toArray(),
    payments
      .find({ companyId, kind: 'SALARY', dueOn: { $gte: fy, $lte: fyEnd } })
      .toArray(),
  ]);
  const members = new Map(people.map((p) => [p.userId, p]));
  const rows = new Map<string, ForecastPerson>();
  const row = (userId: string, name: string) => {
    let r = rows.get(userId);
    if (!r) {
      const p = list.find((x) => x.userId === userId);
      r = {
        userId,
        name: members.get(userId)?.name ?? name,
        avatar: members.get(userId)?.avatar ?? null,
        months: emptyMonths(),
        total: 0,
        rateNow: p?.paid ? rateOn(p.rates, today) : 0,
        cycle: p?.cycle ?? 'MONTHLY',
        changes: (p?.paid ? p.rates : [])
          .filter((x) => x.from > today && x.from <= fyEnd)
          .map((x) => ({ from: x.from, amount: x.amount })),
        startDate: p?.startDate ?? fy,
        endDate: p?.endDate ?? null,
      };
      rows.set(userId, r);
    }
    return r;
  };

  const keys = new Set<string>();
  for (const p of made) {
    keys.add(p.key);
    if (!p.userId || p.currency !== 'INR' || p.status === 'SKIPPED') continue;
    const i = monthIndex(fy, p.dueOn);
    if (i < 0) continue;
    row(p.userId, p.name).months[i] += p.total;
  }

  const from = today > fy ? today : fy;
  for (const profile of list) {
    const person = members.get(profile.userId);
    if (!person || !profile.paid || !profile.rates.length) continue;
    if (profile.currency !== 'INR' || from > fyEnd) continue;
    for (const period of periodsBetween(profile, from, fyEnd)) {
      if (keys.has(`pay:${profile.userId}:${period.start}`)) continue;
      const i = monthIndex(fy, period.dueOn);
      if (i < 0) continue;
      const pay = payForPeriod(profile, period).amount;
      if (pay > 0) row(profile.userId, person.name).months[i] += pay;
    }
  }

  const out = Array.from(rows.values())
    .map((r) => ({ ...r, total: sumOf(r.months) }))
    .filter((r) => r.total > 0);
  out.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const paid = new Set(list.filter((p) => p.paid).map((p) => p.userId));
  return { rows: out, paid };
}

/**
 * A planned hire for a job opening is filled once someone onboarded from
 * that opening has pay set up here: their real pay counts from then on.
 */
async function spotFilled(
  companyId: string,
  hires: PlannedHire[],
  paid: Set<string>,
) {
  const openings = Array.from(
    new Set(hires.filter((h) => h.openingId).map((h) => h.openingId!)),
  );
  if (!openings.length) return hires;
  const onboardings: Array<{
    openingId?: string | null;
    userId?: string | null;
    name: string;
    createdAt?: string | Date;
  }> = await db.onboarding.findMany({
    where: { companyId, openingId: { in: openings } },
  });
  const taken = new Set(
    hires.map((h) => h.filled?.userId).filter(Boolean) as string[],
  );
  const out = hires.map((h) => ({ ...h }));
  for (const openingId of openings) {
    const hired = onboardings
      .filter(
        (o) =>
          o.openingId === openingId &&
          o.userId &&
          paid.has(o.userId) &&
          !taken.has(o.userId),
      )
      .sort((a, b) =>
        String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')),
      );
    const waiting = out
      .filter((h) => h.openingId === openingId && !h.filled)
      .sort((a, b) => a.startMonth.localeCompare(b.startMonth));
    waiting.forEach((h, i) => {
      const o = hired[i];
      if (!o) return;
      h.filled = { userId: o.userId!, name: o.name, on: '', auto: true };
    });
  }
  return out;
}

/* ---------------------------------- views --------------------------------- */

export const planView = (p: PlanDoc, hires = p.hires): PlanView => ({
  fy: p.fy,
  status: p.status,
  lines: p.lines,
  revised: p.revisions > 0,
  hires,
  approved: p.approved
    ? { at: p.approved.at, byName: p.approved.byName }
    : null,
  original: p.revisions > 0 ? p.original : null,
  revisions: p.revisions,
  log: p.log.slice(-60).reverse(),
  updatedAt: p.updatedAt,
});

/** Entries rolled up to top-level categories, month by month. */
function byCategory(
  fy: string,
  entries: Entry[],
  top: (id: string) => string,
  spent: boolean,
) {
  const out = new Map<string, number[]>();
  for (const e of entries) {
    if (e.spent !== spent) continue;
    const i = monthIndex(fy, e.on);
    if (i < 0) continue;
    const id = top(e.categoryId);
    if (!id) continue;
    const months = out.get(id) ?? emptyMonths();
    months[i] += e.amount;
    out.set(id, months);
  }
  return out;
}

/**
 * A year's spending per top-level category, month by month. When the year
 * isn't over yet, the month under way and the months still to come are
 * each category's monthly average of the months already over, so next
 * year's plan doesn't start from a year cut short.
 */
function spentLines(
  fy: string,
  entries: Entry[],
  top: (id: string) => string,
  today: string,
) {
  const spent = byCategory(fy, entries, top, true);
  const over =
    today > monthEnd(addMonths(fy, 11))
      ? 12
      : Math.max(0, monthIndex(fy, today));
  const estimate = over > 0 && over < 12;
  const lines: PlanLine[] = [];
  spent.forEach((months, categoryId) => {
    if (estimate) {
      const average = Math.round(sumOf(months.slice(0, over)) / over);
      for (let i = over; i < 12; i++) months[i] = average;
    }
    if (sumOf(months)) lines.push({ categoryId, months });
  });
  return { lines, estimatedFrom: estimate ? addMonths(fy, over) : null };
}

/** Budget > Plan for one company and financial year. */
export async function planPage(
  company: { id: string; name: string },
  fy: string,
): Promise<PlanPage> {
  const today = todayIst();
  const prevFy = addMonths(fy, -12);
  const { plans } = await budgetCollections();
  const [cats, members] = await Promise.all([
    companyCategories(company.id),
    companyPeople(company.id),
  ]);
  const [data, last, plan, lastPlan, forecast, openings] = await Promise.all([
    companyEntries(company.id, fy, today),
    companyEntries(company.id, prevFy, today),
    plans.findOne({ companyId: company.id, fy }),
    plans.findOne({ companyId: company.id, fy: prevFy }),
    peopleForecast(company.id, fy, today, members),
    db.jobOpening.findMany({
      where: { companyId: company.id, status: JOB_OPENING_STATUS.OPEN },
    }) as Promise<Array<{ id: string; title: string }>>,
  ]);
  const people = forecast.rows;
  const top = topLevelOf(cats);

  const spent = byCategory(fy, data.entries, top, true);
  const committed = byCategory(fy, data.entries, top, false);
  const ids = Array.from(new Set([...spent.keys(), ...committed.keys()]));

  const hires = plan
    ? await spotFilled(company.id, plan.hires, forecast.paid)
    : [];
  const hireTotals = emptyMonths();
  for (const h of hires)
    hireMonths(fy, h).forEach((n, i) => (hireTotals[i] += n));
  const forecastMonths = emptyMonths().map(
    (_, i) => people.reduce((s, p) => s + p.months[i], 0) + hireTotals[i],
  );

  const lastSpent = spentLines(prevFy, last.entries, top, today);

  return {
    companyId: company.id,
    companyName: company.name,
    today,
    fy: { start: fy, label: fyLabel(fy) },
    categories: cats.map(categoryView),
    plan: plan ? planView(plan, hires) : null,
    actual: ids.map((categoryId) => ({
      categoryId,
      spent: spent.get(categoryId) ?? emptyMonths(),
      committed: committed.get(categoryId) ?? emptyMonths(),
    })),
    forecast: {
      people,
      hires: hireTotals,
      months: forecastMonths,
      total: sumOf(forecastMonths),
    },
    lastYear: {
      label: fyLabel(prevFy),
      spent: lastSpent.lines,
      estimatedFrom: lastSpent.estimatedFrom,
      plan: lastPlan?.lines ?? null,
    },
    openings: openings
      .map((o) => ({ id: o.id, title: o.title }))
      .sort((a, b) => a.title.localeCompare(b.title)),
    people: members
      .map((m) => ({ userId: m.userId, name: m.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/* --------------------------------- changes -------------------------------- */

const asMonths = (raw: unknown) => {
  if (!Array.isArray(raw) || raw.length !== 12)
    throw new PaymentError(400, 'A plan needs an amount for each month.');
  return raw.map((v) => {
    const n = Math.round(Number(v) || 0);
    if (n < 0 || n > MAX_MONTH)
      throw new PaymentError(400, 'Each month’s amount must be 0 or more.');
    return n;
  });
};

const sameMonths = (a: number[], b: number[]) =>
  a.length === b.length && a.every((n, i) => n === b[i]);

/** The company's plan for the year, made empty the first time. */
async function ensurePlan(companyId: string, fy: string) {
  const { plans } = await budgetCollections();
  const at = nowIso();
  try {
    const doc = await plans.findOneAndUpdate(
      { companyId, fy },
      {
        $setOnInsert: {
          companyId,
          fy,
          status: 'DRAFT',
          lines: [],
          hires: [],
          approved: null,
          original: null,
          revisions: 0,
          log: [],
          createdAt: at,
          updatedAt: at,
        } satisfies Omit<PlanDoc, '_id'>,
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (doc) return doc;
  } catch (e: any) {
    if (e?.code !== 11000) throw e;
  }
  const doc = await plans.findOne({ companyId, fy });
  if (!doc) throw new PaymentError(500, 'The plan could not be made.');
  return doc;
}

/** Saves a change made from `before`, unless someone else changed it first. */
async function savePlan(
  before: PlanDoc,
  set: Partial<Omit<PlanDoc, '_id' | 'log'>>,
  log: string[],
  actor: SessionUser,
) {
  const { plans } = await budgetCollections();
  const at = nowIso();
  const res = await plans.updateOne(
    { _id: before._id, updatedAt: before.updatedAt },
    {
      $set: { ...set, updatedAt: at },
      ...(log.length
        ? { $push: { log: { $each: log.map((t) => logEntry(actor, t)) } } }
        : {}),
    },
  );
  if (!res.matchedCount)
    throw new PaymentError(
      409,
      'Someone else changed the plan just now. Look again and retry.',
    );
  for (const text of log)
    await recordHistory(
      before.companyId,
      actor,
      'plan',
      `${fyLabel(before.fy)} plan: ${text}`,
    );
}

const topCategory = (cats: CategoryDoc[], id: unknown) => {
  const c = cats.find((x) => x._id.toString() === id);
  if (!c || c.parentId)
    throw new PaymentError(400, 'Plan a top-level category.');
  return c;
};

/** One change to the plan; `body.action` says which. */
export async function changePlan(
  actor: SessionUser,
  companyId: string,
  body: Record<string, any>,
) {
  if (!isFy(body.fy)) throw new PaymentError(400, 'Which year is this for?');
  const fy: string = body.fy;
  const plan = await ensurePlan(companyId, fy);
  const approved = plan.status === 'APPROVED';
  const cats = await companyCategories(companyId);
  const reason = asText(body.reason, 300);
  const why = reason ? ` Why: ${reason}` : '';

  switch (body.action) {
    case 'rule':
      await setOverPlanRule(actor, companyId, body.categoryId, body.rule);
      return;

    case 'line': {
      const cat = topCategory(cats, body.categoryId);
      const id = cat._id.toString();
      const months = asMonths(body.months);
      const old = plan.lines.find((l) => l.categoryId === id);
      if (old && sameMonths(old.months, months)) return;
      if (!old && !sumOf(months)) return;
      if (cat.archived && !old)
        throw new PaymentError(400, 'That category is archived.');
      const lines = plan.lines.filter((l) => l.categoryId !== id);
      if (sumOf(months)) lines.push({ categoryId: id, months });
      const was = old ? sumOf(old.months) : 0;
      const now = sumOf(months);
      const text =
        was === now
          ? `${cat.name}: moved money between months (${money(now)} for the year)`
          : was
            ? `${cat.name}: ${money(was)} → ${money(now)} for the year`
            : `${cat.name}: planned ${money(now)} for the year`;
      await savePlan(
        plan,
        { lines, ...(approved ? { revisions: plan.revisions + 1 } : {}) },
        [`${approved ? 'Revised. ' : ''}${text}.${why}`],
        actor,
      );
      return;
    }

    case 'start': {
      if (approved)
        throw new PaymentError(
          400,
          'This plan is approved. Change it category by category instead.',
        );
      const prevFy = addMonths(fy, -12);
      const source = body.source === 'plan' ? 'plan' : 'spent';
      const top = topLevelOf(cats);
      let base: PlanLine[];
      if (source === 'plan') {
        const { plans } = await budgetCollections();
        const last = await plans.findOne({ companyId, fy: prevFy });
        if (!last?.lines.length)
          throw new PaymentError(
            400,
            `There is no plan for ${fyLabel(prevFy)}.`,
          );
        base = last.lines;
      } else {
        const today = todayIst();
        const last = await companyEntries(companyId, prevFy, today);
        base = spentLines(prevFy, last.entries, top, today).lines;
      }
      const changes: Record<string, unknown> =
        body.changes && typeof body.changes === 'object' ? body.changes : {};
      const pctOf = (id: string) => {
        const n = Number(changes[id] ?? body.all ?? 0);
        return Number.isFinite(n) ? Math.min(1000, Math.max(-100, n)) : 0;
      };
      const people = cats.find((c) => c.system === 'people')?._id.toString();
      const forecast: number[] | null = Array.isArray(body.peopleMonths)
        ? asMonths(body.peopleMonths)
        : null;
      const lines: PlanLine[] = [];
      for (const c of cats) {
        if (c.parentId || c.archived) continue;
        const id = c._id.toString();
        if (id === people && forecast) {
          if (sumOf(forecast)) lines.push({ categoryId: id, months: forecast });
          continue;
        }
        const from = base.find((l) => l.categoryId === id);
        if (!from) continue;
        const k = 1 + pctOf(id) / 100;
        const months = from.months.map((n) => Math.max(0, Math.round(n * k)));
        if (sumOf(months)) lines.push({ categoryId: id, months });
      }
      if (!lines.length)
        throw new PaymentError(
          400,
          `Nothing to start from: ${fyLabel(prevFy)} has no ${source === 'plan' ? 'plan' : 'spending'} yet.`,
        );
      const total = lines.reduce((s, l) => s + sumOf(l.months), 0);
      await savePlan(
        plan,
        { lines },
        [
          `Started from ${fyLabel(prevFy)}’s ${source === 'plan' ? 'plan' : 'spending'}${forecast ? ', People from the forecast' : ''}: ${money(total)} for the year.`,
        ],
        actor,
      );
      return;
    }

    case 'approve': {
      if (approved)
        throw new PaymentError(400, 'The plan is already approved.');
      if (!plan.lines.length)
        throw new PaymentError(400, 'Plan at least one category first.');
      const at = nowIso();
      const total = plan.lines.reduce((s, l) => s + sumOf(l.months), 0);
      await savePlan(
        plan,
        {
          status: 'APPROVED',
          approved: { at, byUserId: actor.id, byName: actor.name ?? null },
          original: plan.original ?? { lines: plan.lines, at },
        },
        [`Approved the plan: ${money(total)} for the year.`],
        actor,
      );
      return;
    }

    case 'hire': {
      const raw = body.hire && typeof body.hire === 'object' ? body.hire : {};
      const opening =
        typeof raw.openingId === 'string' && raw.openingId
          ? ((await db.jobOpening.findFirst({
              where: { id: raw.openingId, companyId },
            })) as { id: string; title: string } | null)
          : null;
      if (raw.openingId && !opening)
        throw new PaymentError(400, 'That job opening isn’t in this company.');
      const title = asText(raw.title, 120) ?? opening?.title ?? null;
      if (!title) throw new PaymentError(400, 'Say what the role is.');
      const pay = Math.round(Number(raw.monthlyPay));
      if (!Number.isFinite(pay) || pay <= 0 || pay > 100_000_000)
        throw new PaymentError(400, 'Put in the expected pay a month.');
      const startMonth = isDay(raw.startMonth)
        ? `${raw.startMonth.slice(0, 7)}-01`
        : null;
      if (
        !startMonth ||
        startMonth < addMonths(fy, -12) ||
        startMonth > addMonths(fy, 11)
      )
        throw new PaymentError(400, 'Pick the month they start.');
      const old = plan.hires.find((h) => h.id === raw.id);
      const hire: PlannedHire = {
        id: old?.id ?? randomUUID(),
        title,
        monthlyPay: pay,
        startMonth,
        openingId: opening?.id ?? null,
        filled: old?.filled ?? null,
      };
      const hires = old
        ? plan.hires.map((h) => (h.id === old.id ? hire : h))
        : [...plan.hires, hire];
      await savePlan(
        plan,
        { hires },
        [
          old
            ? `Changed the planned hire ${title}: ${money(pay)} a month from ${longMonthName(startMonth)}.`
            : `Planned a hire: ${title}, ${money(pay)} a month from ${longMonthName(startMonth)}.`,
        ],
        actor,
      );
      return;
    }

    case 'remove-hire': {
      const old = plan.hires.find((h) => h.id === body.id);
      if (!old) return;
      await savePlan(
        plan,
        { hires: plan.hires.filter((h) => h.id !== old.id) },
        [`Removed the planned hire ${old.title}.`],
        actor,
      );
      return;
    }

    case 'fill-hire': {
      const old = plan.hires.find((h) => h.id === body.id);
      if (!old) throw new PaymentError(404, 'That planned hire is gone.');
      let filled: PlannedHire['filled'] = null;
      if (body.filled) {
        const userId = typeof body.userId === 'string' ? body.userId : null;
        const person = userId
          ? (await companyPeople(companyId)).find((p) => p.userId === userId)
          : null;
        if (userId && !person)
          throw new PaymentError(400, 'That person isn’t in this company.');
        filled = {
          userId: person?.userId ?? null,
          name: person?.name ?? null,
          on: todayIst(),
          auto: false,
        };
      }
      await savePlan(
        plan,
        {
          hires: plan.hires.map((h) =>
            h.id === old.id ? { ...h, filled } : h,
          ),
        },
        [
          filled
            ? `${old.title} is hired${filled.name ? `: ${filled.name}` : ''}. Their real pay counts from now on.`
            : `${old.title} is back to planned.`,
        ],
        actor,
      );
      return;
    }

    default:
      throw new PaymentError(400, 'Unknown change to the plan.');
  }
}

/** The financial year asked for, or this one. */
export const fyFrom = (raw: unknown) => (isFy(raw) ? raw : fyStart(todayIst()));
