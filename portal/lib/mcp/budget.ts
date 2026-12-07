import { cashView } from '@/lib/budget/cash';
import { budgetCheck } from '@/lib/budget/checks';
import { saveExpense } from '@/lib/budget/edit';
import { rangeFrom } from '@/lib/budget/routes';
import { budgetView } from '@/lib/budget/server';
import { ownedCompanies } from '@/lib/budget/store';
import { monthIndexes, plannedIn } from '@/lib/budget/types';
import { isDay, todayIst } from '@/lib/payments/schedule';
import { PaymentError } from '@/lib/payments/store';
import type { SessionUser } from '@/lib/permissions/server';

import { type Tool, ToolError } from './shared';

/*
 * Budget tools for Claude (Subhakar's plan, #54), for company owners only,
 * like the Budget tab: how a month, quarter or year is going against the
 * plan, how long the money lasts, and adding an expense from a chat ("add
 * ₹4,500 for the team lunch to Office").
 */

const isOwner = async (user: SessionUser) =>
  (await ownedCompanies(user.id)).length > 0;

async function attempt<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof PaymentError) throw new ToolError(e.message);
    throw e;
  }
}

async function findCompany(user: SessionUser, ref: unknown) {
  const companies = await ownedCompanies(user.id);
  if (!companies.length)
    throw new ToolError('The budget is for company owners, and you own none.');
  const wanted = typeof ref === 'string' ? ref.trim().toLowerCase() : '';
  if (!wanted) {
    if (companies.length === 1) return companies[0];
    throw new ToolError(
      `Say which company: ${companies.map((c) => c.name).join(', ')}.`,
    );
  }
  const match = companies.find(
    (c) => c.id === ref || c.name.trim().toLowerCase() === wanted,
  );
  if (!match)
    throw new ToolError(
      `No company "${ref}" that you own. Yours: ${companies.map((c) => c.name).join(', ')}.`,
    );
  return match;
}

const tabLink = (origin: string, view?: string) =>
  `${origin}/admin?tab=budget${view ? `&view=${view}` : ''}`;

const COMPANY = {
  type: 'string',
  description:
    'Company name or id. Needed only when you own more than one company.',
};

export const BUDGET_TOOLS: Tool[] = [
  {
    name: 'budget_summary',
    title: 'Budget summary',
    description:
      "How a company's spending is going for a month, quarter or financial year (April to March), in rupees: spent, still to pay, planned and left, per category, and what's due in the next 30 days. Spent counts pay and claims paid plus expenses typed in; still to pay counts pay dates and subscription renewals not yet paid. Owners only.",
    inputSchema: {
      type: 'object',
      properties: {
        company: COMPANY,
        period: {
          type: 'string',
          enum: ['month', 'quarter', 'year'],
          description: 'Defaults to month.',
        },
        at: {
          type: 'string',
          description:
            'Any day in the period, YYYY-MM-DD. Defaults to today, so the current month, quarter or year.',
        },
      },
    },
    annotations: { readOnlyHint: true },
    visible: isOwner,
    run: async (user, args, context) =>
      attempt(async () => {
        const company = await findCompany(user, args?.company);
        const range = rangeFrom({ period: args?.period, at: args?.at });
        const v = await budgetView(company, range);
        const months = monthIndexes(v.fy.start, range.from, range.to);
        const byId = new Map(v.categories.map((c) => [c.id, c]));
        const sums = new Map<string, { spent: number; stillToPay: number }>();
        for (const l of v.lines) {
          const top = byId.get(l.categoryId)?.parentId ?? l.categoryId;
          const s = sums.get(top) ?? { spent: 0, stillToPay: 0 };
          s.spent += l.spent;
          s.stillToPay += l.committed;
          sums.set(top, s);
        }
        const categories = v.categories
          .filter((c) => !c.parentId)
          .map((c) => {
            const line = v.plan?.lines.find((l) => l.categoryId === c.id);
            const s = sums.get(c.id) ?? { spent: 0, stillToPay: 0 };
            const planned = line ? plannedIn([line], months) : null;
            return {
              name: c.name,
              ...s,
              planned,
              left: planned === null ? null : planned - s.spent - s.stillToPay,
            };
          })
          .filter((c) => c.spent || c.stillToPay || c.planned);
        const planned = v.plan?.lines.length
          ? plannedIn(v.plan.lines, months)
          : null;
        return {
          company: company.name,
          period: range.label,
          from: range.from,
          to: range.to,
          spent: v.totals.spent,
          stillToPay: v.totals.committed,
          planned,
          left:
            planned === null
              ? null
              : planned - v.totals.spent - v.totals.committed,
          plan: v.plan
            ? v.plan.status === 'APPROVED'
              ? v.plan.revised
                ? 'approved, revised since'
                : 'approved'
              : 'draft'
            : 'none',
          categories,
          next30Days: v.upcoming.map((u) => ({
            on: u.on,
            what: u.title,
            detail: u.detail || undefined,
            amount: u.amount,
          })),
          closedMonths: v.closed,
          notInRupees: v.otherCurrencies,
          link: tabLink(context.origin),
        };
      }),
  },
  {
    name: 'budget_runway',
    title: 'Cash runway',
    description:
      "How long a company's money lasts: the latest bank balance an owner typed in (on the 1st of a month), the monthly burn (average spending of the last three full months), and the runway in months. Owners only.",
    inputSchema: {
      type: 'object',
      properties: { company: COMPANY },
    },
    annotations: { readOnlyHint: true },
    visible: isOwner,
    run: async (user, args, context) =>
      attempt(async () => {
        const company = await findCompany(user, args?.company);
        const c = await cashView(company.id);
        return {
          company: company.name,
          balance: c.latest
            ? { amount: c.latest.amount, on: c.latest.month }
            : null,
          burnPerMonth: c.burn?.average ?? null,
          burnFrom: c.burn?.months ?? [],
          runwayMonths: c.runway?.months ?? null,
          lastsUntil: c.runway?.until ?? null,
          missingBalanceFor: c.missing,
          note: !c.latest
            ? 'No bank balance typed in yet: add one in Budget > Cash.'
            : !c.burn
              ? 'Burn needs at least one full month of spending.'
              : undefined,
          link: tabLink(context.origin, 'cash'),
        };
      }),
  },
  {
    name: 'add_expense',
    title: 'Add a budget expense',
    description:
      "Adds spending to a company's budget, in rupees: a bill, a purchase, a subscription charge. Category by name (a category or sub-category, e.g. 'Software' or 'Office'). Pay and claims are added by Payments, not here. Bills can be attached in the Budget tab after. Answers what is left of that category's plan for the month. Owners only.",
    inputSchema: {
      type: 'object',
      properties: {
        company: COMPANY,
        title: { type: 'string', description: 'What it was.' },
        amount: { type: 'number', description: 'Rupees that left the bank.' },
        category: { type: 'string', description: 'Category name.' },
        spentOn: {
          type: 'string',
          description: 'YYYY-MM-DD. Defaults to today; never ahead of today.',
        },
        vendor: { type: 'string', description: 'Who was paid. Optional.' },
        note: { type: 'string' },
      },
      required: ['title', 'amount', 'category'],
    },
    visible: isOwner,
    run: async (user, args, context) =>
      attempt(async () => {
        const company = await findCompany(user, args?.company);
        const spentOn = isDay(args?.spentOn) ? args.spentOn : todayIst();
        const view = await budgetView(company, rangeFrom({ at: spentOn }));
        const live = view.categories.filter((c) => !c.archived);
        const wanted = String(args?.category ?? '')
          .trim()
          .toLowerCase();
        const cat = live.find((c) => c.name.toLowerCase() === wanted);
        if (!cat)
          throw new ToolError(
            `No category "${args?.category}". Pick one of: ${live.map((c) => c.name).join(', ')}.`,
          );
        const doc = await saveExpense(user, company.id, null, {
          title: args?.title,
          amount: args?.amount,
          spentOn,
          categoryId: cat.id,
          vendor: args?.vendor,
          note: args?.note,
        });
        const check = await budgetCheck(
          company.id,
          { categoryId: cat.id },
          0,
          spentOn,
        ).catch(() => null);
        return {
          added: {
            id: doc._id.toString(),
            title: doc.title,
            amount: doc.amount,
            spentOn: doc.spentOn,
            category: cat.name,
          },
          plan: check
            ? {
                category: check.name,
                month: check.month,
                planned: check.planned,
                spentAndStillToPay: check.used,
                left: check.left,
              }
            : null,
          addBill: tabLink(context.origin, 'expenses'),
        };
      }),
  },
];
