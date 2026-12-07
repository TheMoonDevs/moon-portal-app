import {
  fromHeader,
  isResendConfigured,
  sendEmails,
  senderAddress,
} from '@/lib/email/resend';
import { portalOrigin } from '@/lib/hiring/digest';
import { db } from '@/lib/mongodb/db-client';
import { todayIst } from '@/lib/payments/schedule';
import { companyOwners, PaymentError, toObjectId } from '@/lib/payments/store';
import { formatAmount } from '@/lib/payments/types';

import { cashView } from './cash';
import {
  type BudgetPeriod,
  fyStart,
  monthName,
  type PeriodRange,
  periodRange,
  shiftPeriod,
} from './periods';
import { companyEntries, type Entry, topLevelOf } from './server';
import { budgetCollections, companyCategories, type ReportDoc } from './store';
import {
  type BudgetReport,
  monthIndexes,
  plannedIn,
  type ReportRow,
  type ReportSummary,
} from './types';

/*
 * Reports (Subhakar's plan, #50), made when a month is closed: the month's,
 * and the quarter's or year's when that month ends one. Each keeps its
 * numbers as they were: planned against actual per category with the
 * month's notes, the biggest changes from the period before, the share
 * that went on people, and the runway. Kept under Budget > Reports and
 * emailed to the company's owners.
 */

const QUARTER_ENDS = ['06', '09', '12', '03'];
const money = (n: number) => formatAmount(n, 'INR');

/** Entries of every financial year a range touches. */
async function entriesFor(companyId: string, range: PeriodRange) {
  const today = todayIst();
  const fys = Array.from(new Set([fyStart(range.from), fyStart(range.to)]));
  const lists = await Promise.all(
    fys.map((fy) => companyEntries(companyId, fy, today)),
  );
  return lists.flatMap((l) => l.entries);
}

const sumByTop = (
  entries: Entry[],
  range: { from: string; to: string },
  top: (id: string) => string,
) => {
  const out = new Map<string, number>();
  for (const e of entries) {
    if (!e.spent || e.on < range.from || e.on > range.to) continue;
    const id = top(e.categoryId);
    if (id) out.set(id, (out.get(id) ?? 0) + e.amount);
  }
  return out;
};

export async function buildReport(
  companyId: string,
  range: PeriodRange,
): Promise<BudgetReport> {
  const fy = fyStart(range.from);
  const before = shiftPeriod(range.period, range.from, -1);
  const { plans, months } = await budgetCollections();
  const [company, cats, now, then, plan, closes, cash] = await Promise.all([
    db.company.findFirst({ where: { id: companyId } }) as Promise<{
      name: string;
    } | null>,
    companyCategories(companyId),
    entriesFor(companyId, range),
    entriesFor(companyId, before),
    plans.findOne({ companyId, fy }),
    months
      .find({ companyId, month: { $gte: range.from, $lte: range.to } })
      .toArray(),
    cashView(companyId),
  ]);
  const top = topLevelOf(cats);
  const actual = sumByTop(now, range, top);
  const prior = sumByTop(then, before, top);
  const idx = monthIndexes(fy, range.from, range.to);
  const rows: ReportRow[] = cats
    .filter((c) => !c.parentId)
    .map((c) => {
      const id = c._id.toString();
      const line = plan?.lines.find((l) => l.categoryId === id);
      const notes = closes
        .flatMap((m) => m.notes)
        .filter((n) => n.categoryId === id)
        .map((n) => n.text);
      return {
        categoryId: id,
        name: c.name,
        planned: line ? plannedIn([line], idx) : 0,
        actual: actual.get(id) ?? 0,
        before: prior.get(id) ?? 0,
        note: notes.length ? notes.join(' ') : null,
      };
    })
    .filter((r) => r.planned || r.actual || r.before)
    .sort((a, b) => b.actual - a.actual || b.planned - a.planned);
  const total = rows.reduce((s, r) => s + r.actual, 0);
  const peopleId = cats.find((c) => c.system === 'people')?._id.toString();
  const people = rows.find((r) => r.categoryId === peopleId)?.actual ?? 0;
  return {
    companyName: company?.name ?? 'The company',
    label: range.label,
    beforeLabel: before.label,
    planned: rows.reduce((s, r) => s + r.planned, 0),
    actual: total,
    rows,
    people: {
      actual: people,
      share: total ? Math.round((people / total) * 1000) / 10 : 0,
    },
    cash: {
      balance: cash.latest?.amount ?? null,
      balanceOn: cash.latest?.month ?? null,
      burn: cash.burn?.average ?? null,
      runway: cash.runway?.months ?? null,
    },
  };
}

/** The reports a closed month makes: its own, and its quarter's or year's. */
export async function makeReports(companyId: string, month: string) {
  const kinds: BudgetPeriod[] = ['month'];
  const mm = month.slice(5, 7);
  if (QUARTER_ENDS.includes(mm)) kinds.push('quarter');
  if (mm === '03') kinds.push('year');
  const { reports } = await budgetCollections();
  for (const period of kinds) {
    const range = periodRange(period, month);
    const report = await buildReport(companyId, range);
    const at = new Date().toISOString();
    // A month closed again after reopening makes its report again.
    const saved = await reports.findOneAndUpdate(
      { companyId, period, from: range.from },
      {
        $set: { to: range.to, report, emailedTo: 0, createdAt: at },
        $setOnInsert: { companyId, period, from: range.from },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (saved) {
      const sent = await emailReport(companyId, saved).catch((e) => {
        console.error('[budget] report email', e);
        return 0;
      });
      if (sent)
        await reports.updateOne(
          { _id: saved._id },
          { $set: { emailedTo: sent } },
        );
    }
  }
}

export const reportSummary = (r: ReportDoc): ReportSummary => ({
  id: r._id.toString(),
  period: r.period,
  from: r.from,
  to: r.to,
  label: r.report.label,
  planned: r.report.planned,
  actual: r.report.actual,
  createdAt: r.createdAt,
});

export async function listReports(companyId: string) {
  const { reports } = await budgetCollections();
  const list = await reports
    .find({ companyId })
    .sort({ from: -1, period: 1 })
    .limit(60)
    .toArray();
  return list.map(reportSummary);
}

export async function getReport(companyId: string, id: string) {
  const { reports } = await budgetCollections();
  const doc = await reports.findOne({
    _id: toObjectId(id) ?? undefined,
    companyId,
  });
  if (!doc) throw new PaymentError(404, 'That report is gone.');
  return { ...reportSummary(doc), report: doc.report };
}

export const REPORT_URL = (id: string) =>
  `/admin?tab=budget&view=reports&report=${id}`;

/* ---------------------------------- email --------------------------------- */

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The biggest moves from the period before, up or down. */
export const biggestChanges = (r: BudgetReport, n = 3) =>
  [...r.rows]
    .map((row) => ({ ...row, change: row.actual - row.before }))
    .filter((row) => row.change !== 0)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, n);

async function emailReport(companyId: string, doc: ReportDoc) {
  const address = senderAddress('budget');
  if (!address || !isResendConfigured()) return 0;
  const owners = await companyOwners(companyId);
  if (!owners.length) return 0;
  const users: Array<{
    id: string;
    name?: string | null;
    email?: string | null;
  }> = await db.user.findMany({
    where: { id: { in: owners.map((o) => o.userId) } },
    select: { id: true, name: true, email: true },
  });
  const to = users.filter((u) => u.email);
  if (!to.length) return 0;
  const r = doc.report;
  const link = `${portalOrigin()}${REPORT_URL(doc._id.toString())}`;
  const left = r.planned - r.actual;
  const headline = r.planned
    ? `${money(r.actual)} spent of ${money(r.planned)} planned: ${left >= 0 ? `${money(left)} under` : `${money(-left)} over`}.`
    : `${money(r.actual)} spent.`;
  const changes = biggestChanges(r);
  const text = [
    `${r.companyName}, ${r.label}`,
    headline,
    '',
    ...r.rows.map(
      (row) =>
        `${row.name}: ${money(row.actual)}${row.planned ? ` of ${money(row.planned)}` : ''}${row.note ? ` (${row.note})` : ''}`,
    ),
    '',
    changes.length ? `Biggest changes from ${r.beforeLabel}:` : '',
    ...changes.map(
      (c) =>
        `${c.name}: ${c.change > 0 ? '+' : '−'}${money(Math.abs(c.change))}`,
    ),
    '',
    `People: ${money(r.people.actual)}, ${r.people.share}% of the spending.`,
    r.cash.runway !== null
      ? `Runway: ${r.cash.runway} months at ${money(r.cash.burn ?? 0)} a month.`
      : '',
    '',
    `Open it in the Portal: ${link}`,
  ]
    .filter((l, i, all) => l !== '' || all[i - 1] !== '')
    .join('\n');
  const cell = 'padding:6px 0;border-bottom:1px solid #eee;font-size:13px';
  const rows = r.rows
    .map((row) => {
      const over = row.planned && row.actual > row.planned;
      return `<tr><td style="${cell}">${esc(row.name)}${row.note ? `<div style="color:#6b6b73;font-size:12px">${esc(row.note)}</div>` : ''}</td><td style="${cell};text-align:right;color:#6b6b73">${row.planned ? esc(money(row.planned)) : '–'}</td><td style="${cell};text-align:right;font-weight:600;color:${over ? '#b45309' : '#18181b'}">${esc(money(row.actual))}</td></tr>`;
    })
    .join('');
  const html = `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"><div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;color:#18181b"><div style="background:#0f1f38;color:#fff;padding:18px 24px;font-size:13px;letter-spacing:.08em;text-transform:uppercase">${esc(r.companyName)} · Budget report</div><div style="padding:24px"><p style="margin:0;font-size:20px;font-weight:700">${esc(r.label)}</p><p style="margin:6px 0 18px;font-size:15px;color:#3f3f46">${esc(headline)}</p><table style="width:100%;border-collapse:collapse"><tr><th style="text-align:left;font-size:11px;color:#8a8a93;font-weight:500;padding-bottom:4px">Category</th><th style="text-align:right;font-size:11px;color:#8a8a93;font-weight:500">Planned</th><th style="text-align:right;font-size:11px;color:#8a8a93;font-weight:500">Actual</th></tr>${rows}</table>${changes.length ? `<p style="margin:18px 0 6px;font-size:13px;font-weight:600">Biggest changes from ${esc(r.beforeLabel)}</p>${changes.map((c) => `<p style="margin:0;font-size:13px;color:#3f3f46">${esc(c.name)}: ${c.change > 0 ? '+' : '−'}${esc(money(Math.abs(c.change)))}</p>`).join('')}` : ''}<p style="margin:18px 0 0;font-size:13px;color:#3f3f46">People: ${esc(money(r.people.actual))}, ${r.people.share}% of the spending.${r.cash.runway !== null ? `<br>Runway: ${r.cash.runway} months at ${esc(money(r.cash.burn ?? 0))} a month.` : ''}</p><p style="margin:22px 0 0"><a href="${esc(link)}" style="display:inline-block;background:#1d4ed8;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:14px;font-weight:600">Open the report</a></p></div></div><p style="max-width:560px;margin:12px auto 0;font-size:11px;color:#8a8a93;text-align:center">Sent to ${esc(r.companyName)}’s owners by the Portal when ${esc(monthName(doc.to, true))} was closed.</p></body></html>`;
  const results = await sendEmails(
    to.map((u) => ({
      from: fromHeader(address, r.companyName),
      to: u.email!,
      subject: `${r.companyName} budget, ${r.label}: ${money(r.actual)} spent`,
      text,
      html,
      tags: [
        { name: 'source', value: 'portal-budget' },
        { name: 'kind', value: 'report' },
      ],
    })),
    `budget-report-${doc._id.toString()}-${doc.createdAt}`,
  );
  return results.filter((x) => !x.error).length;
}
