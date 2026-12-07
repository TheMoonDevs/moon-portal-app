import { strToU8, zipSync } from 'fflate';

import { readBill } from '@/lib/payments/storage';
import {
  collections as paymentCollections,
  toObjectId,
} from '@/lib/payments/store';
import type { PaymentKind } from '@/lib/payments/types';

import { type PeriodRange } from './periods';
import { budgetView } from './server';
import { budgetCollections, companyCategories } from './store';
import { monthIndexes, plannedIn } from './types';

/*
 * Budget export (Subhakar's plan, #53): one zip for the accountant with the
 * period's spending line by line, a summary per category against the plan,
 * and the bills themselves. Bills are added while the zip stays small enough
 * to download in one go; any left out are still linked from the spreadsheet.
 */

/** Keeps the download well under what a server response may carry. */
const MAX_BILL_BYTES = 3.5 * 1024 * 1024;

const KIND_WORD: Record<PaymentKind, string> = {
  SALARY: 'Pay',
  TRIAL: 'Trial pay',
  CLAIM: 'Claim',
  ONE_OFF: 'One-off payment',
};

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  // Neutralise spreadsheet formulas, then quote.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};
const csv = (head: string[], rows: unknown[][]) =>
  `\uFEFF${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

const fileSafe = (s: string) =>
  s
    .replace(/[^\w\s.-]+/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 60) || 'bill';

const extOf = (name: string, type: string) => {
  const m = /\.([a-z0-9]{2,5})$/i.exec(name);
  if (m) return m[1].toLowerCase();
  if (type === 'application/pdf') return 'pdf';
  if (type.startsWith('image/')) return type.slice(6).replace('jpeg', 'jpg');
  return 'bin';
};

interface Row {
  on: string;
  type: string;
  categoryId: string;
  what: string;
  vendor: string;
  amount: number;
  currency: string;
  note: string;
  bill: { key: string; name: string; type: string; size: number } | null;
  link: string;
}

export async function budgetExport(
  company: { id: string; name: string },
  range: PeriodRange,
  origin: string,
) {
  const companyId = company.id;
  const { expenses } = await budgetCollections();
  const { payments, claims } = await paymentCollections();
  const [cats, paid, spending, view] = await Promise.all([
    companyCategories(companyId),
    payments
      .find({
        companyId,
        status: 'PAID',
        'paid.on': { $gte: range.from, $lte: range.to },
      })
      .toArray(),
    expenses
      .find({ companyId, spentOn: { $gte: range.from, $lte: range.to } })
      .toArray(),
    budgetView(company, range),
  ]);
  const claimIds = paid
    .map((p) => toObjectId(p.claimId))
    .filter((id) => id !== null);
  const claimList = claimIds.length
    ? await claims.find({ _id: { $in: claimIds } }).toArray()
    : [];
  const claimById = new Map(claimList.map((c) => [c._id.toString(), c]));
  const byId = new Map(cats.map((c) => [c._id.toString(), c]));
  const systemId = (s: string) =>
    cats.find((c) => c.system === s)?._id.toString() ?? '';

  const rows: Row[] = [
    ...paid.map((p): Row => {
      const claim = p.claimId ? claimById.get(p.claimId) : undefined;
      return {
        on: p.paid?.on ?? p.dueOn,
        type: KIND_WORD[p.kind],
        categoryId: systemId(p.kind === 'CLAIM' ? 'claims' : 'people'),
        what: `${p.name}: ${p.label}`,
        vendor: '',
        amount: p.total,
        currency: p.currency,
        note: [p.paid?.method, p.paid?.reference].filter(Boolean).join(' '),
        bill: claim?.bill ?? null,
        link: claim?.bill
          ? `${origin}/api/payments/claims/${claim._id.toString()}/bill`
          : '',
      };
    }),
    ...spending.map(
      (e): Row => ({
        on: e.spentOn,
        type: 'Expense',
        categoryId: e.categoryId,
        what: e.title,
        vendor: e.vendor ?? '',
        amount: e.amount,
        currency: 'INR',
        note: e.note ?? '',
        bill: e.bill ?? null,
        link: e.bill
          ? `${origin}/api/budget/expenses/${e._id.toString()}/bill`
          : '',
      }),
    ),
  ].sort((a, b) => a.on.localeCompare(b.on) || a.what.localeCompare(b.what));

  // Bills, while they fit.
  const files: Record<string, Uint8Array> = {};
  const names = new Map<Row, string>();
  const used = new Set<string>();
  let bytes = 0;
  let left = 0;
  for (const r of rows) {
    if (!r.bill) continue;
    if (bytes + r.bill.size > MAX_BILL_BYTES) {
      left++;
      continue;
    }
    const data = await readBill(r.bill.key).catch(() => null);
    if (!data) {
      left++;
      continue;
    }
    let name = `bills/${r.on} ${fileSafe(r.what)}.${extOf(r.bill.name, r.bill.type)}`;
    for (let i = 2; used.has(name); i++)
      name = name.replace(/( \(\d+\))?(\.[a-z0-9]+)$/, ` (${i})$2`);
    used.add(name);
    names.set(r, name.slice(6));
    files[name] = new Uint8Array(data);
    bytes += data.length;
  }

  const catName = (id: string) => {
    const c = byId.get(id);
    if (!c) return ['No category', ''];
    const parent = c.parentId ? byId.get(c.parentId) : null;
    return parent ? [parent.name, c.name] : [c.name, ''];
  };

  files['spending.csv'] = strToU8(
    csv(
      [
        'Date',
        'Type',
        'Category',
        'Sub-category',
        'What',
        'Paid to',
        'Amount',
        'Currency',
        'Note',
        'Bill in this zip',
        'Bill link (sign in to open)',
      ],
      rows.map((r) => [
        r.on,
        r.type,
        ...catName(r.categoryId),
        r.what,
        r.vendor,
        r.amount,
        r.currency,
        r.note,
        names.get(r) ?? '',
        r.link,
      ]),
    ),
  );

  // Planned against spent and still to pay, per top-level category.
  const months = monthIndexes(view.fy.start, range.from, range.to);
  const tops = cats.filter((c) => !c.parentId);
  const sums = new Map<string, { spent: number; committed: number }>();
  for (const l of view.lines) {
    const c = byId.get(l.categoryId);
    const top = c?.parentId ?? l.categoryId;
    const s = sums.get(top) ?? { spent: 0, committed: 0 };
    s.spent += l.spent;
    s.committed += l.committed;
    sums.set(top, s);
  }
  const summary = tops
    .map((c) => {
      const id = c._id.toString();
      const line = view.plan?.lines.find((l) => l.categoryId === id);
      const s = sums.get(id) ?? { spent: 0, committed: 0 };
      return {
        name: c.name,
        planned: line ? plannedIn([line], months) : 0,
        ...s,
      };
    })
    .filter((r) => r.planned || r.spent || r.committed);
  const total = summary.reduce(
    (t, r) => ({
      planned: t.planned + r.planned,
      spent: t.spent + r.spent,
      committed: t.committed + r.committed,
    }),
    { planned: 0, spent: 0, committed: 0 },
  );
  files['summary.csv'] = strToU8(
    csv(
      ['Category', 'Planned', 'Spent', 'Still to pay', 'Left of plan'],
      [
        ...summary.map((r) => [
          r.name,
          r.planned || '',
          r.spent,
          r.committed,
          r.planned ? r.planned - r.spent - r.committed : '',
        ]),
        [
          'Total',
          total.planned || '',
          total.spent,
          total.committed,
          total.planned ? total.planned - total.spent - total.committed : '',
        ],
      ],
    ),
  );

  const other = rows.filter((r) => r.currency !== 'INR').length;
  files['README.txt'] = strToU8(
    [
      `${company.name}, budget for ${range.label} (${range.from} to ${range.to})`,
      `Exported from the Portal on ${new Date().toISOString().slice(0, 10)}.`,
      '',
      'spending.csv  every payment made and expense in the period, by date',
      'summary.csv   each category: planned, spent, still to pay, left',
      'bills/        the bills attached to them',
      '',
      left
        ? `${left} ${left === 1 ? 'bill was' : 'bills were'} left out to keep this download small. Open ${left === 1 ? 'it' : 'them'} from the "Bill link" column while signed in to the Portal.`
        : 'Every attached bill is in bills/.',
      other
        ? `${other} ${other === 1 ? 'payment is' : 'payments are'} not in rupees: see the Currency column. They are not in summary.csv.`
        : '',
    ]
      .filter((l, i, all) => l !== '' || all[i - 1] !== '')
      .join('\r\n'),
  );

  const stamp = `${fileSafe(company.name).replace(/ /g, '-')}-budget-${range.from.slice(0, 7)}${range.period === 'month' ? '' : `-${range.period}`}`;
  return {
    name: `${stamp}.zip`,
    bytes: zipSync(files, { level: 6 }),
  };
}
