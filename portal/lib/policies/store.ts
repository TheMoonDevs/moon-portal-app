import { z } from 'zod';

import { getMongoDb } from '@/lib/db/mongoose';
import { db } from '@/lib/mongodb/db-client';
import { isAllowedInCompany } from '@/lib/permissions/company';
import type { SessionUser } from '@/lib/permissions/server';
import { getCompanyAccess } from '@/lib/workspace/server';
import { COMPANY_STATUS, MEMBER_STATUS } from '@/models/workspace';

import { type CompanyRef, DEFAULTS_UPDATED, type PolicyKind } from './info';
import { DEFAULT_LEAVE, type LeavePolicy } from './leave';
import { DEFAULT_PRINCIPLES, type PrinciplesDoc } from './principles';

/*
 * Company policies in MongoDB. The defaults live in code (./leave.ts,
 * ./principles.ts) and every company shows them until an owner edits one.
 * An edit is saved as the company's own copy:
 *   CompanyPolicy  { _id: "<companyId>:<kind>", companyId, kind,
 *                    content (null = the default), hidden, updatedAt,
 *                    updatedBy }
 * Reset to default deletes `content`, so the company follows the defaults
 * again, improvements included.
 */

type PolicyContent = { leave: LeavePolicy; principles: PrinciplesDoc };

export interface PolicyDoc {
  _id: string;
  companyId: string;
  kind: PolicyKind;
  content: LeavePolicy | PrinciplesDoc | null;
  hidden: boolean;
  updatedAt: string;
  updatedBy: { id: string; name: string } | null;
}

export interface ShownPolicy<K extends PolicyKind = PolicyKind> {
  kind: K;
  content: PolicyContent[K];
  /** The company changed it from the default. */
  edited: boolean;
  hidden: boolean;
  /** YYYY-MM-DD it last changed. */
  updated: string;
}

async function collection() {
  const mongo = await getMongoDb();
  return mongo.collection<PolicyDoc>('CompanyPolicy');
}

const defaultOf = <K extends PolicyKind>(kind: K) =>
  (kind === 'leave' ? DEFAULT_LEAVE : DEFAULT_PRINCIPLES) as PolicyContent[K];

/** A company's policies as shown: its copy where edited, else the default. */
export async function loadPolicies(companyId: string | null) {
  const own = companyId
    ? await (await collection()).find({ companyId }).toArray()
    : [];
  const shown = (<K extends PolicyKind>(kind: K): ShownPolicy<K> => {
    const doc = own.find((d) => d.kind === kind);
    return {
      kind,
      content: (doc?.content as PolicyContent[K] | null) ?? defaultOf(kind),
      edited: !!doc?.content,
      hidden: !!doc?.hidden,
      updated:
        doc?.content && doc.updatedAt
          ? doc.updatedAt.slice(0, 10)
          : DEFAULTS_UPDATED,
    };
  }) as <K extends PolicyKind>(kind: K) => ShownPolicy<K>;
  return { leave: shown('leave'), principles: shown('principles') };
}

export type LoadedPolicies = Awaited<ReturnType<typeof loadPolicies>>;

/* ------------------------------- companies -------------------------------- */

const toRef = (c: { id: string; name: string; slug?: string | null }) => ({
  id: c.id,
  name: c.name,
  slug: c.slug || c.id,
});

/** An active, non-personal company by its slug (or id). */
export async function companyBySlug(slug: string): Promise<CompanyRef | null> {
  const bySlug = await db.company.findFirst({
    where: { slug, status: COMPANY_STATUS.ACTIVE },
  });
  const company =
    bySlug ??
    (/^[a-f0-9]{24}$/i.test(slug)
      ? await db.company.findFirst({
          where: { id: slug, status: COMPANY_STATUS.ACTIVE },
        })
      : null);
  if (!company || company.isPersonal) return null;
  return toRef(company);
}

/** The person's active companies (no Personal), with whether they own each. */
export async function companiesOf(
  userId: string,
): Promise<(CompanyRef & { owner: boolean })[]> {
  const members: Array<{ companyId: string; roleKeys?: string[] | null }> =
    await db.companyMember.findMany({
      where: { userId, status: MEMBER_STATUS.ACTIVE },
    });
  if (!members.length) return [];
  const companies: Array<{
    id: string;
    name: string;
    slug?: string | null;
    isPersonal?: boolean;
  }> = await db.company.findMany({
    where: {
      id: { in: members.map((m) => m.companyId) },
      status: COMPANY_STATUS.ACTIVE,
    },
  });
  return companies
    .filter((c) => !c.isPersonal)
    .map((c) => ({
      ...toRef(c),
      owner: !!members
        .find((m) => m.companyId === c.id)
        ?.roleKeys?.includes('owner'),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Who may edit a company's policies: its admins, that is anyone holding
 * `companies:edit` there (the Owner role has it), and portal admins.
 */
export const POLICY_EDIT_PERMISSION = 'companies:edit';

export async function canEditPolicies(
  user: SessionUser | null | undefined,
  companyId: string,
) {
  if (!user) return false;
  if (isAllowedInCompany(user, null, POLICY_EDIT_PERMISSION)) return true;
  const access = await getCompanyAccess(user.id, companyId);
  return isAllowedInCompany(
    user,
    access?.member ? access : null,
    POLICY_EDIT_PERMISSION,
  );
}

/* --------------------------------- saving --------------------------------- */

const text = (max: number) => z.string().trim().min(1).max(max);
const lines = (max: number) => z.array(text(400)).max(max);

export const leaveSchema = z.object({
  inShort: text(1200),
  rules: z
    .array(z.object({ title: text(160), body: text(1500) }))
    .min(1)
    .max(30),
  example: z.string().trim().max(1500),
  holidays: z
    .array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        name: text(80),
        optional: z.boolean().optional(),
      }),
    )
    .max(120),
});

export const principlesSchema = z.object({
  intro: z.object({
    title: text(200),
    body: z.string().trim().max(1200),
    dreams: lines(6),
  }),
  how: z.object({ title: text(200), body: z.string().trim().max(1500) }),
  principles: z
    .array(
      z.object({
        id: z
          .string()
          .trim()
          .regex(/^[a-z0-9-]{1,60}$/),
        title: text(200),
        short: text(300),
        body: z.string().trim().max(2000),
        strike: lines(12).optional(),
        looksLike: lines(6),
        notThis: lines(6).optional(),
        ask: text(300),
      }),
    )
    .min(1)
    .max(20),
  closing: z.string().trim().max(600),
});

export class PolicyError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Saves a company's own copy and/or whether it is hidden. */
export async function savePolicy(input: {
  companyId: string;
  kind: PolicyKind;
  content?: unknown;
  hidden?: boolean;
  by: { id: string; name: string };
}) {
  const set: Partial<PolicyDoc> = {
    companyId: input.companyId,
    kind: input.kind,
    updatedAt: new Date().toISOString(),
    updatedBy: input.by,
  };
  if (input.content !== undefined) {
    const parsed = (
      input.kind === 'leave' ? leaveSchema : principlesSchema
    ).safeParse(input.content);
    if (!parsed.success)
      throw new PolicyError(
        400,
        parsed.error.issues[0]?.message
          ? `Check the policy: ${parsed.error.issues[0].path.join(' ')} ${parsed.error.issues[0].message}`
          : 'The policy is not valid.',
      );
    const content = parsed.data as LeavePolicy | PrinciplesDoc;
    if (input.kind === 'leave') {
      const leave = content as LeavePolicy;
      leave.holidays.sort((a, b) => a.date.localeCompare(b.date));
    } else {
      const ids = (content as PrinciplesDoc).principles.map((p) => p.id);
      if (new Set(ids).size !== ids.length)
        throw new PolicyError(400, 'Two principles have the same id.');
    }
    set.content = content;
  }
  if (input.hidden !== undefined) set.hidden = input.hidden;
  // A new record starts as the default and shown; never both set and filled.
  const onInsert: Partial<PolicyDoc> = {};
  if (!('content' in set)) onInsert.content = null;
  if (!('hidden' in set)) onInsert.hidden = false;
  await (
    await collection()
  ).updateOne(
    { _id: `${input.companyId}:${input.kind}` },
    { $set: set, $setOnInsert: onInsert },
    { upsert: true },
  );
}

/** Goes back to the default wording (keeps whether it is hidden). */
export async function resetPolicy(input: {
  companyId: string;
  kind: PolicyKind;
  by: { id: string; name: string };
}) {
  await (
    await collection()
  ).updateOne(
    { _id: `${input.companyId}:${input.kind}` },
    {
      $set: {
        content: null,
        updatedAt: new Date().toISOString(),
        updatedBy: input.by,
      },
    },
  );
}

export { type CompanyRef, isPolicyKind, type PolicyKind } from './info';
