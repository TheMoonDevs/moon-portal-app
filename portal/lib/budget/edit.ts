import { randomUUID } from 'crypto';
import { ObjectId } from 'mongodb';

import { isDay, longDay, todayIst } from '@/lib/payments/schedule';
import {
  budgetBillPrefix,
  checkBill,
  presignBillUpload,
} from '@/lib/payments/storage';
import {
  asAmount,
  asText,
  logEntry,
  nowIso,
  PaymentError,
  toObjectId,
} from '@/lib/payments/store';
import { formatAmount } from '@/lib/payments/types';
import type { SessionUser } from '@/lib/permissions/server';

import { assertOpen } from './locks';
import { nextRenewal } from './server';
import {
  budgetCollections,
  type CategoryDoc,
  companyCategories,
  type ExpenseDoc,
  recordHistory,
  type StoredBill,
  type SubscriptionDoc,
} from './store';
import { SUB_CYCLES, type SubCycle } from './types';

/*
 * Changes owners make on the Budget tab. Every route checks the person is
 * an owner of the company first (requireBudgetOwner).
 */

const money = (n: number) => formatAmount(n, 'INR');

/* ---------------------------------- bills --------------------------------- */

/** A signed link to upload one bill: `{ fileName, fileType, size }`. */
export async function budgetBillUpload(
  companyId: string,
  body: Record<string, unknown>,
) {
  const type = asText(body.fileType, 100) ?? '';
  const size = Number(body.size) || 0;
  const problem = checkBill(type, size);
  if (problem) throw new PaymentError(400, problem);
  const name = asText(body.fileName, 120) ?? 'bill';
  const ext = name.includes('.')
    ? name
        .split('.')
        .pop()!
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 5)
    : '';
  const key = `${budgetBillPrefix(companyId)}${Date.now()}-${randomUUID().slice(0, 8)}${ext ? `.${ext}` : ''}`;
  return { key, ...(await presignBillUpload(key, type, size)) };
}

/** A bill sent with an expense, checked to be one uploaded for this company. */
export function parseBill(
  companyId: string,
  raw: unknown,
): StoredBill | null | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const key = asText(r.key, 300);
  if (!key || !key.startsWith(budgetBillPrefix(companyId)))
    throw new PaymentError(400, 'That bill was not uploaded here.');
  const type = asText(r.type, 100) ?? '';
  const size = Number(r.size) || 0;
  const problem = checkBill(type, size);
  if (problem) throw new PaymentError(400, problem);
  return { key, name: asText(r.name, 120) ?? 'bill', type, size };
}

/* -------------------------------- categories ------------------------------ */

async function liveCategory(companyId: string, id: unknown) {
  const cats = await companyCategories(companyId);
  const cat = cats.find((c) => c._id.toString() === id);
  if (!cat) throw new PaymentError(400, 'Pick a category.');
  return { cat, cats };
}

/**
 * One change to the categories:
 *   { action: 'add', name, parentId? }      a category, or a sub-category
 *   { action: 'rename', id, name }
 *   { action: 'archive' | 'restore', id }   archiving keeps what's in it
 *   { action: 'move', id, direction: -1 | 1 }
 */
export async function changeCategories(
  actor: SessionUser,
  companyId: string,
  body: Record<string, unknown>,
) {
  const { categories } = await budgetCollections();
  const cats = await companyCategories(companyId);
  const at = nowIso();
  const name = asText(body.name, 60);
  const sameName = (n: string, parentId: string | null, except?: string) =>
    cats.some(
      (c) =>
        c._id.toString() !== except &&
        c.parentId === parentId &&
        c.name.toLowerCase() === n.toLowerCase(),
    );

  if (body.action === 'add') {
    if (!name) throw new PaymentError(400, 'Name the category.');
    const parentId = asText(body.parentId, 64);
    const parent = parentId
      ? cats.find((c) => c._id.toString() === parentId)
      : null;
    if (parentId && (!parent || parent.parentId))
      throw new PaymentError(400, 'Sub-categories go one level deep.');
    if (sameName(name, parentId))
      throw new PaymentError(400, `There is already a “${name}”.`);
    const siblings = cats.filter((c) => c.parentId === parentId);
    await categories.insertOne({
      _id: new ObjectId(),
      companyId,
      name,
      parentId,
      system: null,
      seed: null,
      order: Math.max(0, ...siblings.map((c) => c.order)) + 10,
      archived: false,
      createdAt: at,
      updatedAt: at,
    });
    await recordHistory(
      companyId,
      actor,
      'category',
      parent
        ? `Added the category ${parent.name} › ${name}`
        : `Added the category ${name}`,
    );
    return;
  }

  const cat = cats.find((c) => c._id.toString() === body.id);
  if (!cat) throw new PaymentError(404, 'That category is gone.');
  const id = cat._id.toString();

  if (body.action === 'rename') {
    if (!name) throw new PaymentError(400, 'Name the category.');
    if (sameName(name, cat.parentId, id))
      throw new PaymentError(400, `There is already a “${name}”.`);
    await categories.updateOne(
      { _id: cat._id },
      { $set: { name, updatedAt: at } },
    );
    if (name !== cat.name)
      await recordHistory(
        companyId,
        actor,
        'category',
        `Renamed the category ${cat.name} to ${name}`,
      );
    return;
  }
  if (body.action === 'archive' || body.action === 'restore') {
    const archived = body.action === 'archive';
    if (archived && cat.system)
      throw new PaymentError(
        400,
        `${cat.name} is filled from Payments, so it stays.`,
      );
    // A category's sub-categories go with it.
    await categories.updateMany(
      { companyId, $or: [{ _id: cat._id }, { parentId: id }] },
      { $set: { archived, updatedAt: at } },
    );
    if (!archived && cat.parentId)
      await categories.updateOne(
        { _id: new ObjectId(cat.parentId) },
        { $set: { archived: false, updatedAt: at } },
      );
    await recordHistory(
      companyId,
      actor,
      'category',
      `${archived ? 'Archived' : 'Restored'} the category ${cat.name}`,
    );
    return;
  }
  if (body.action === 'move') {
    const siblings = cats.filter((c) => c.parentId === cat.parentId);
    const i = siblings.findIndex((c) => c._id.toString() === id);
    const j = i + (Number(body.direction) < 0 ? -1 : 1);
    if (j < 0 || j >= siblings.length) return;
    const ordered = [...siblings];
    [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    await categories.bulkWrite(
      ordered.map((c, k) => ({
        updateOne: {
          filter: { _id: c._id },
          update: { $set: { order: (k + 1) * 10, updatedAt: at } },
        },
      })),
    );
    return;
  }
  throw new PaymentError(400, 'Unknown change.');
}

/* --------------------------------- expenses -------------------------------- */

/**
 * Adds or changes an expense: `{ title, vendor?, amount, spentOn,
 * categoryId, note?, bill?, readFromBill? }`. Rupees, whole.
 */
export async function saveExpense(
  actor: SessionUser,
  companyId: string,
  expenseId: string | null,
  body: Record<string, unknown>,
) {
  const { expenses } = await budgetCollections();
  const existing = expenseId
    ? await expenses.findOne({
        _id: toObjectId(expenseId) ?? undefined,
        companyId,
      })
    : null;
  if (expenseId && !existing)
    throw new PaymentError(404, 'That expense is gone.');

  const title = asText(body.title, 120);
  if (!title) throw new PaymentError(400, 'Say what it was.');
  const amount = asAmount(body.amount);
  if (!amount) throw new PaymentError(400, 'Enter the amount in rupees.');
  if (!isDay(body.spentOn)) throw new PaymentError(400, 'Pick the day.');
  if (body.spentOn > todayIst())
    throw new PaymentError(400, 'The day can’t be ahead of today.');
  const spentOn = body.spentOn;
  await assertOpen(companyId, spentOn, existing?.spentOn ?? '');
  const { cat } = await liveCategory(companyId, body.categoryId);
  if (cat.archived && cat._id.toString() !== existing?.categoryId)
    throw new PaymentError(400, `${cat.name} is archived.`);
  const bill = parseBill(companyId, body.bill);
  const fields = {
    title,
    vendor: asText(body.vendor, 120),
    amount,
    spentOn,
    categoryId: cat._id.toString(),
    note: asText(body.note, 1000),
    ...(bill !== undefined && { bill }),
    ...(body.readFromBill !== undefined && {
      readFromBill: !!body.readFromBill,
    }),
  };
  const at = nowIso();

  if (!existing) {
    const doc: ExpenseDoc = {
      _id: new ObjectId(),
      companyId,
      bill: null,
      subscriptionId: null,
      readFromBill: false,
      ...fields,
      addedById: actor.id,
      addedByName: actor.name ?? null,
      log: [logEntry(actor, `Added: ${title}, ${money(amount)}`)],
      createdAt: at,
      updatedAt: at,
    };
    await expenses.insertOne(doc);
    await recordHistory(
      companyId,
      actor,
      'expense',
      `Added the expense ${title}: ${money(amount)} on ${longDay(spentOn)}, ${cat.name}`,
    );
    return doc;
  }
  const changes: string[] = [];
  if (existing.amount !== amount)
    changes.push(`amount ${money(existing.amount)} → ${money(amount)}`);
  if (existing.spentOn !== spentOn) changes.push(`day → ${longDay(spentOn)}`);
  if (existing.categoryId !== fields.categoryId)
    changes.push(`category → ${cat.name}`);
  if (existing.title !== title) changes.push(`title → ${title}`);
  if (
    bill !== undefined &&
    (bill?.key ?? null) !== (existing.bill?.key ?? null)
  )
    changes.push(bill ? 'new bill' : 'bill removed');
  await expenses.updateOne(
    { _id: existing._id },
    {
      $set: { ...fields, updatedAt: at },
      ...(changes.length && {
        $push: { log: logEntry(actor, `Changed ${changes.join(', ')}`) },
      }),
    },
  );
  if (changes.length)
    await recordHistory(
      companyId,
      actor,
      'expense',
      `Changed the expense ${existing.title}: ${changes.join(', ')}`,
    );
  return { ...existing, ...fields };
}

export async function deleteExpense(
  actor: SessionUser,
  companyId: string,
  expenseId: string,
) {
  const { expenses } = await budgetCollections();
  const existing = await expenses.findOne({
    _id: toObjectId(expenseId) ?? undefined,
    companyId,
  });
  if (!existing) throw new PaymentError(404, 'That expense is gone.');
  await assertOpen(companyId, existing.spentOn);
  const res = await expenses.deleteOne({ _id: existing._id });
  if (!res.deletedCount) throw new PaymentError(404, 'That expense is gone.');
  await recordHistory(
    companyId,
    actor,
    'expense',
    `Deleted the expense ${existing.title}: ${money(existing.amount)} on ${longDay(existing.spentOn)}`,
  );
}

/* ------------------------------ subscriptions ------------------------------ */

/**
 * Adds or changes a subscription: `{ name, vendor?, amount, cycle, nextOn,
 * categoryId, note?, active? }`.
 */
export async function saveSubscription(
  actor: SessionUser,
  companyId: string,
  subId: string | null,
  body: Record<string, unknown>,
) {
  const { subscriptions } = await budgetCollections();
  const existing = subId
    ? await subscriptions.findOne({
        _id: toObjectId(subId) ?? undefined,
        companyId,
      })
    : null;
  if (subId && !existing)
    throw new PaymentError(404, 'That subscription is gone.');
  const name = asText(body.name, 80);
  if (!name) throw new PaymentError(400, 'Name it.');
  const amount = asAmount(body.amount);
  if (!amount) throw new PaymentError(400, 'Enter the price in rupees.');
  const cycle = SUB_CYCLES.includes(body.cycle as SubCycle)
    ? (body.cycle as SubCycle)
    : null;
  if (!cycle) throw new PaymentError(400, 'Pick how often it renews.');
  if (!isDay(body.nextOn))
    throw new PaymentError(400, 'Pick the next renewal date.');
  const { cat } = await liveCategory(companyId, body.categoryId);
  if (cat.archived && cat._id.toString() !== existing?.categoryId)
    throw new PaymentError(400, `${cat.name} is archived.`);
  const fields = {
    name,
    vendor: asText(body.vendor, 120),
    amount,
    cycle,
    nextOn: body.nextOn,
    categoryId: cat._id.toString(),
    note: asText(body.note, 1000),
    active: body.active === undefined ? true : !!body.active,
  };
  const at = nowIso();
  if (!existing) {
    const doc: SubscriptionDoc = {
      _id: new ObjectId(),
      companyId,
      ...fields,
      lastRenewedOn: null,
      remindedFor: null,
      log: [logEntry(actor, `Added: ${name}, ${money(amount)}`)],
      createdAt: at,
      updatedAt: at,
    };
    await subscriptions.insertOne(doc);
    await recordHistory(
      companyId,
      actor,
      'subscription',
      `Added the subscription ${name}: ${money(amount)}, next on ${longDay(fields.nextOn)}`,
    );
    return doc;
  }
  const changes: string[] = [];
  if (existing.amount !== amount)
    changes.push(`price ${money(existing.amount)} → ${money(amount)}`);
  if (existing.nextOn !== fields.nextOn)
    changes.push(`next renewal → ${longDay(fields.nextOn)}`);
  if (existing.cycle !== cycle) changes.push('how often');
  if (existing.active !== fields.active)
    changes.push(fields.active ? 'restarted' : 'stopped');
  await subscriptions.updateOne(
    { _id: existing._id },
    {
      $set: { ...fields, updatedAt: at },
      ...(changes.length && {
        $push: { log: logEntry(actor, `Changed ${changes.join(', ')}`) },
      }),
    },
  );
  if (changes.length)
    await recordHistory(
      companyId,
      actor,
      'subscription',
      `Changed the subscription ${existing.name}: ${changes.join(', ')}`,
    );
  return { ...existing, ...fields };
}

export async function deleteSubscription(
  actor: SessionUser,
  companyId: string,
  subId: string,
) {
  const { subscriptions } = await budgetCollections();
  const existing = await subscriptions.findOneAndDelete({
    _id: toObjectId(subId) ?? undefined,
    companyId,
  });
  if (!existing) throw new PaymentError(404, 'That subscription is gone.');
  await recordHistory(
    companyId,
    actor,
    'subscription',
    `Deleted the subscription ${existing.name}`,
  );
}

/**
 * What happened on a renewal date:
 *   { action: 'renewed', amount?, on?, bill? }  records it as an expense and
 *       moves the date on; a different amount becomes the new price
 *   { action: 'skipped' }                       it didn't renew this time
 *   { action: 'stopped' }                       it has ended
 */
export async function settleRenewal(
  actor: SessionUser,
  companyId: string,
  subId: string,
  body: Record<string, unknown>,
) {
  const { subscriptions, expenses } = await budgetCollections();
  const sub = await subscriptions.findOne({
    _id: toObjectId(subId) ?? undefined,
    companyId,
  });
  if (!sub) throw new PaymentError(404, 'That subscription is gone.');
  if (!sub.active) throw new PaymentError(400, `${sub.name} has stopped.`);
  const at = nowIso();
  const today = todayIst();

  if (body.action === 'stopped') {
    await subscriptions.updateOne(
      { _id: sub._id },
      {
        $set: { active: false, updatedAt: at },
        $push: { log: logEntry(actor, 'Stopped') },
      },
    );
    await recordHistory(
      companyId,
      actor,
      'subscription',
      `${sub.name} stopped`,
    );
    return;
  }
  const next = nextRenewal(sub.nextOn, sub.cycle);
  if (body.action === 'skipped') {
    await subscriptions.updateOne(
      { _id: sub._id, nextOn: sub.nextOn },
      {
        $set: { nextOn: next, updatedAt: at },
        $push: {
          log: logEntry(actor, `Didn’t renew on ${longDay(sub.nextOn)}`),
        },
      },
    );
    await recordHistory(
      companyId,
      actor,
      'subscription',
      `${sub.name} didn’t renew on ${longDay(sub.nextOn)}`,
    );
    return;
  }
  if (body.action !== 'renewed') throw new PaymentError(400, 'Unknown change.');

  const amount = body.amount === undefined ? sub.amount : asAmount(body.amount);
  if (!amount) throw new PaymentError(400, 'Enter what it cost.');
  const on = isDay(body.on) ? body.on : sub.nextOn > today ? today : sub.nextOn;
  if (on > today)
    throw new PaymentError(400, 'The day can’t be ahead of today.');
  await assertOpen(companyId, on);
  const bill = parseBill(companyId, body.bill) ?? null;

  // Only the first press moves the date on; a second one finds it moved.
  const moved = await subscriptions.updateOne(
    { _id: sub._id, nextOn: sub.nextOn },
    {
      $set: {
        nextOn: next,
        lastRenewedOn: on,
        amount,
        updatedAt: at,
      },
      $push: {
        log: logEntry(
          actor,
          `Renewed on ${longDay(on)}, ${money(amount)}${amount !== sub.amount ? ` (was ${money(sub.amount)})` : ''}`,
        ),
      },
    },
  );
  if (!moved.modifiedCount) return;
  await expenses.insertOne({
    _id: new ObjectId(),
    companyId,
    title: sub.name,
    vendor: sub.vendor,
    amount,
    spentOn: on,
    categoryId: sub.categoryId,
    note: null,
    bill,
    subscriptionId: sub._id.toString(),
    readFromBill: false,
    addedById: actor.id,
    addedByName: actor.name ?? null,
    log: [logEntry(actor, `Renewal of ${sub.name}, ${money(amount)}`)],
    createdAt: at,
    updatedAt: at,
  });
  await recordHistory(
    companyId,
    actor,
    'subscription',
    `${sub.name} renewed on ${longDay(on)}: ${money(amount)}`,
  );
}

export type { CategoryDoc };
