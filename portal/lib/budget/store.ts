import type { ObjectId } from 'mongodb';
import type { NextResponse } from 'next/server';

import { getMongoDb } from '@/lib/db/mongoose';
import { db } from '@/lib/mongodb/db-client';
import { PaymentError } from '@/lib/payments/store';
import type { LogEntry } from '@/lib/payments/types';
import { getSessionUser, type SessionUser } from '@/lib/permissions/server';
import { fail } from '@/lib/workspace/server';
import { COMPANY_STATUS, MEMBER_STATUS } from '@/models/workspace';

import {
  type BudgetReport,
  type CategoryView,
  DEFAULT_CATEGORIES,
  type HistoryArea,
  type HistoryEntry,
  type OverPlanRule,
  type PlanLine,
  type PlannedHire,
  type PlanStatus,
  type SubCycle,
  type SystemCategory,
} from './types';

/*
 * The budget in MongoDB:
 *   BudgetCategory      a company's categories; { companyId, seed } is unique
 *                       for the defaults made the first time Budget opens
 *   BudgetExpense       a bill or other spending typed in by an owner
 *   BudgetSubscription  something that renews: price, how often, next date
 *   BudgetPlan          the plan for one financial year; { companyId, fy }
 *                       is unique
 *   BudgetBalance       the bank balance on the 1st of a month, typed in;
 *                       { companyId, month } is unique
 *   BudgetMonth         a month's close: why categories went over, and the
 *                       lock that stops its numbers changing
 *   BudgetReport        a report made when a month, quarter or year closes
 *   BudgetHistory       every change anyone made to the budget, with who
 * Payments come from the Payment collection (lib/payments).
 */

export interface CategoryDoc {
  _id: ObjectId;
  companyId: string;
  name: string;
  parentId: string | null;
  system: SystemCategory | null;
  /** Which default it was made from, so the defaults are made once. */
  seed: string | null;
  order: number;
  archived: boolean;
  /**
   * Over its plan: just warn (the default), or have an owner OK what
   * others approve (claims under Reimbursements, one-offs under People).
   */
  overPlan?: OverPlanRule;
  createdAt: string;
  updatedAt: string;
}

export interface StoredBill {
  key: string;
  name: string;
  type: string;
  size: number;
}

export interface ExpenseDoc {
  _id: ObjectId;
  companyId: string;
  title: string;
  vendor: string | null;
  amount: number;
  spentOn: string;
  categoryId: string;
  note: string | null;
  bill: StoredBill | null;
  subscriptionId: string | null;
  readFromBill: boolean;
  addedById: string;
  addedByName: string | null;
  log: LogEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionDoc {
  _id: ObjectId;
  companyId: string;
  name: string;
  vendor: string | null;
  amount: number;
  cycle: SubCycle;
  nextOn: string;
  categoryId: string;
  note: string | null;
  active: boolean;
  lastRenewedOn: string | null;
  /** The renewal date the 3-days-before reminder went out for. */
  remindedFor: string | null;
  log: LogEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface PlanDoc {
  _id: ObjectId;
  companyId: string;
  /** 1 April of the year it plans. */
  fy: string;
  status: PlanStatus;
  lines: PlanLine[];
  hires: PlannedHire[];
  approved: { at: string; byUserId: string; byName: string | null } | null;
  /** Frozen the first time it was approved. */
  original: { lines: PlanLine[]; at: string } | null;
  revisions: number;
  log: LogEntry[];
  /** Plan alerts already sent: `<month|quarter>:<from>:<categoryId>:<80|100>`. */
  alerted?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface BalanceDoc {
  _id: ObjectId;
  companyId: string;
  /** The month's first day: the balance on the 1st. */
  month: string;
  amount: number;
  note: string | null;
  byUserId: string;
  byName: string | null;
  /** The month the owners were last reminded to type in a balance for. */
  remindedFor?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MonthDoc {
  _id: ObjectId;
  companyId: string;
  /** The month's first day. */
  month: string;
  locked: { at: string; byUserId: string; byName: string | null } | null;
  /** One line for each category that went over its plan. */
  notes: Array<{ categoryId: string; text: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface ReportDoc {
  _id: ObjectId;
  companyId: string;
  period: 'month' | 'quarter' | 'year';
  from: string;
  to: string;
  report: BudgetReport;
  emailedTo: number;
  createdAt: string;
}

export interface HistoryDoc {
  _id: ObjectId;
  companyId: string;
  area: HistoryArea;
  text: string;
  byUserId: string | null;
  byName: string | null;
  at: string;
}

let indexed = false;

export async function budgetCollections() {
  const mongo = await getMongoDb();
  const categories = mongo.collection<CategoryDoc>('BudgetCategory');
  const expenses = mongo.collection<ExpenseDoc>('BudgetExpense');
  const subscriptions = mongo.collection<SubscriptionDoc>('BudgetSubscription');
  const plans = mongo.collection<PlanDoc>('BudgetPlan');
  const balances = mongo.collection<BalanceDoc>('BudgetBalance');
  const months = mongo.collection<MonthDoc>('BudgetMonth');
  const reports = mongo.collection<ReportDoc>('BudgetReport');
  const history = mongo.collection<HistoryDoc>('BudgetHistory');
  if (!indexed) {
    indexed = true;
    await Promise.all([
      categories.createIndex(
        { companyId: 1, seed: 1 },
        {
          unique: true,
          partialFilterExpression: { seed: { $type: 'string' } },
        },
      ),
      expenses.createIndex({ companyId: 1, spentOn: -1 }),
      subscriptions.createIndex({ companyId: 1, active: 1, nextOn: 1 }),
      subscriptions.createIndex({ active: 1, nextOn: 1 }),
      plans.createIndex({ companyId: 1, fy: 1 }, { unique: true }),
      balances.createIndex({ companyId: 1, month: -1 }, { unique: true }),
      months.createIndex({ companyId: 1, month: -1 }, { unique: true }),
      reports.createIndex(
        { companyId: 1, period: 1, from: 1 },
        { unique: true },
      ),
      history.createIndex({ companyId: 1, at: -1 }),
    ]).catch((e) => {
      indexed = false;
      console.error('Budget indexes', e);
    });
  }
  return {
    categories,
    expenses,
    subscriptions,
    plans,
    balances,
    months,
    reports,
    history,
  };
}

/* --------------------------------- access --------------------------------- */

export const isOwnerMember = (member: { roleKeys?: string[] | null } | null) =>
  !!member && (member.roleKeys ?? []).includes('owner');

/**
 * Only the company's owners see its budget: no permission opens it.
 * A PERSONAL space has no budget.
 */
export async function requireBudgetOwner(
  companyId: string | null | undefined,
): Promise<
  | { response: NextResponse; user: null; company: null }
  | { response: null; user: SessionUser; company: { id: string; name: string } }
> {
  const user = await getSessionUser();
  if (!user)
    return {
      response: fail(401, 'Authentication required.'),
      user: null,
      company: null,
    };
  if (!companyId)
    return {
      response: fail(400, 'companyId is required.'),
      user: null,
      company: null,
    };
  const company = await db.company.findFirst({ where: { id: companyId } });
  const member = company
    ? await db.companyMember.findFirst({
        where: { userId: user.id, companyId, status: MEMBER_STATUS.ACTIVE },
      })
    : null;
  if (!company || !member)
    return {
      response: fail(404, 'Company not found.'),
      user: null,
      company: null,
    };
  if (company.isPersonal || !isOwnerMember(member))
    return {
      response: fail(403, 'Only the company’s owners see its budget.'),
      user: null,
      company: null,
    };
  return {
    response: null,
    user,
    company: { id: company.id, name: company.name },
  };
}

/** The active companies the user owns, by name. */
export async function ownedCompanies(userId: string) {
  const members: Array<{ companyId: string; roleKeys?: string[] | null }> =
    await db.companyMember.findMany({
      where: { userId, status: MEMBER_STATUS.ACTIVE },
    });
  const ids = members.filter(isOwnerMember).map((m) => m.companyId);
  if (!ids.length) return [];
  const companies: Array<{ id: string; name: string; isPersonal?: boolean }> =
    await db.company.findMany({
      where: { id: { in: ids }, status: COMPANY_STATUS.ACTIVE },
    });
  return companies
    .filter((c) => !c.isPersonal)
    .map((c) => ({ id: c.id, name: c.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function budgetFailure(e: unknown) {
  if (e instanceof PaymentError) return { status: e.status, error: e.message };
  console.error('Budget', e);
  return { status: 500, error: 'Something went wrong with the budget.' };
}

/* ------------------------------- categories ------------------------------- */

const seedOf = (name: string, system?: SystemCategory) =>
  system ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** The company's categories, making the defaults the first time. */
export async function companyCategories(companyId: string) {
  const { categories } = await budgetCollections();
  const list = await categories.find({ companyId }).toArray();
  if (list.some((c) => c.seed)) return sortCategories(list);
  const now = new Date().toISOString();
  await categories
    .bulkWrite(
      DEFAULT_CATEGORIES.map((c, i) => ({
        updateOne: {
          filter: { companyId, seed: seedOf(c.name, c.system) },
          update: {
            $setOnInsert: {
              companyId,
              name: c.name,
              parentId: null,
              system: c.system ?? null,
              seed: seedOf(c.name, c.system),
              order: (i + 1) * 10,
              archived: false,
              createdAt: now,
              updatedAt: now,
            },
          },
          upsert: true,
        },
      })),
      { ordered: false },
    )
    // Two tabs opening Budget at once: the other one made them.
    .catch((e) => {
      if (e?.code !== 11000) throw e;
    });
  return sortCategories(await categories.find({ companyId }).toArray());
}

/** Top-level categories in order, each followed by its sub-categories. */
export function sortCategories(list: CategoryDoc[]) {
  const byOrder = (a: CategoryDoc, b: CategoryDoc) =>
    a.order - b.order || a.name.localeCompare(b.name);
  const tops = list.filter((c) => !c.parentId).sort(byOrder);
  const out: CategoryDoc[] = [];
  for (const top of tops) {
    out.push(top);
    out.push(
      ...list.filter((c) => c.parentId === top._id.toString()).sort(byOrder),
    );
  }
  // A sub-category whose parent is gone still shows, at the end.
  const seen = new Set(out.map((c) => c._id.toString()));
  out.push(...list.filter((c) => !seen.has(c._id.toString())).sort(byOrder));
  return out;
}

export const categoryView = (c: CategoryDoc): CategoryView => ({
  id: c._id.toString(),
  name: c.name,
  parentId: c.parentId,
  system: c.system,
  archived: c.archived,
  overPlan: c.overPlan ?? 'warn',
});

/* --------------------------------- history -------------------------------- */

/**
 * Keeps one change to the budget for the History list. Never throws: the
 * change itself matters more than its record.
 */
export async function recordHistory(
  companyId: string,
  actor: Pick<SessionUser, 'id' | 'name'> | null,
  area: HistoryArea,
  text: string,
) {
  try {
    const { history } = await budgetCollections();
    await history.insertOne({
      companyId,
      area,
      text,
      byUserId: actor?.id ?? null,
      byName: actor?.name ?? null,
      at: new Date().toISOString(),
    } as HistoryDoc);
  } catch (e) {
    console.error('[budget] history', e);
  }
}

export const systemCategoryId = (list: CategoryDoc[], system: SystemCategory) =>
  list.find((c) => c.system === system)?._id.toString() ?? '';

const HISTORY_PAGE = 50;
const HISTORY_AREAS: HistoryArea[] = [
  'plan',
  'expense',
  'subscription',
  'category',
  'cash',
  'month',
];

/** The budget's changes, newest first: `before` (an ISO time) pages back. */
export async function historyList(
  companyId: string,
  opts: { area?: string | null; before?: string | null } = {},
): Promise<{ entries: HistoryEntry[]; more: boolean }> {
  const { history } = await budgetCollections();
  const area = HISTORY_AREAS.find((a) => a === opts.area);
  const list = await history
    .find({
      companyId,
      ...(area ? { area } : {}),
      ...(opts.before ? { at: { $lt: opts.before } } : {}),
    })
    .sort({ at: -1 })
    .limit(HISTORY_PAGE + 1)
    .toArray();
  return {
    entries: list.slice(0, HISTORY_PAGE).map((h) => ({
      id: h._id.toString(),
      area: h.area,
      text: h.text,
      byName: h.byName,
      at: h.at,
    })),
    more: list.length > HISTORY_PAGE,
  };
}
