'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { addMonths, longMonthName, monthName } from '@/lib/budget/periods';
import type {
  BudgetReport,
  BudgetView,
  CategoryView,
  HistoryArea,
  HistoryEntry,
  MonthClose,
  ReportSummary,
} from '@/lib/budget/types';
import { longDay, shortDay } from '@/lib/payments/schedule';
import { formatAmount } from '@/lib/payments/types';
import { cn } from '@/lib/utils';
import { PortalSdk } from '@/utils/services/PortalSdk';

import {
  AdminButton,
  AdminModal,
  EmptyState,
  Field,
  Icon,
  Panel,
  PanelHeader,
  Pill,
  Segmented,
  SkeletonRows,
  TextInput,
} from '../shared/AdminUI';
import { errorText } from '../Workspace/shared';

/*
 * Month close, reports and history (Subhakar's plan, #48–#51).
 *   CloseBanner    asks to close last month once it is over
 *   CloseDialog    the checks, a line for each category over plan, lock;
 *                  or, once closed, who closed it and a way to reopen it
 *   ReportsTab     the reports made when months were closed
 *   HistoryDialog  every change to the budget, newest first
 */

const monthOf = (day: string) => `${day.slice(0, 7)}-01`;
const shortMonth = (month: string) => longMonthName(month).split(' ')[0];

/** Last month, while it is still open and had money moving or a plan. */
export const monthToClose = (data: BudgetView) => {
  const last = addMonths(monthOf(data.today), -1);
  const fyEnd = addMonths(data.fy.start, 11);
  if (last < data.fy.start || last > fyEnd) return null;
  if (data.closed.includes(last)) return null;
  const bar = data.months.find((m) => m.month === last);
  if (!data.plan?.lines.length && !bar?.spent) return null;
  return last;
};

export const CloseBanner = ({
  month,
  onOpen,
}: {
  month: string;
  onOpen: () => void;
}) => (
  <Panel className="flex flex-wrap items-center gap-3 px-5 py-3.5">
    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-[19px] text-neutral-300 auto-light:bg-black/[0.05] auto-light:text-neutral-600">
      <Icon name="lock_clock" />
    </span>
    <div className="min-w-0 flex-1">
      <p className="text-sm font-medium text-neutral-100 auto-light:text-neutral-900">
        {longMonthName(month)} is over
      </p>
      <p className="text-xs text-neutral-500">
        Check its bills, then close it so its numbers stop changing. Closing
        makes its report.
      </p>
    </div>
    <AdminButton size="sm" tone="primary" icon="lock" onClick={onOpen}>
      Close {shortMonth(month)}
    </AdminButton>
  </Panel>
);

/* ------------------------------- close dialog ------------------------------ */

const CheckRow = ({
  ok,
  title,
  detail,
}: {
  ok: boolean;
  title: string;
  detail?: string;
}) => (
  <div className="flex items-start gap-3 py-2.5">
    <Icon
      name={ok ? 'check_circle' : 'error'}
      className={cn(
        'mt-0.5 text-[18px]',
        ok
          ? 'text-emerald-400 auto-light:text-emerald-600'
          : 'text-amber-400 auto-light:text-amber-600',
      )}
    />
    <div className="min-w-0">
      <p className="text-sm text-neutral-200 auto-light:text-neutral-800">
        {title}
      </p>
      {detail && <p className="text-xs text-neutral-500">{detail}</p>}
    </div>
  </div>
);

export const CloseDialog = ({
  companyId,
  month,
  today,
  categories,
  onClose,
  onChanged,
}: {
  companyId: string;
  month: string;
  today: string;
  categories: CategoryView[];
  onClose: () => void;
  onChanged: () => void;
}) => {
  const [state, setState] = useState<MonthClose | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    PortalSdk.getData(
      `/api/budget/months?companyId=${companyId}&month=${month}`,
      null,
    )
      .then((res) => setState(res?.data ?? null))
      .catch((err) => {
        toast.error(errorText(err));
        closeRef.current();
      });
  }, [companyId, month]);

  const nameOf = (id: string) =>
    categories.find((c) => c.id === id)?.name ?? 'A category';
  const isOver = month < monthOf(today);

  const send = async (action: 'close' | 'reopen') => {
    setSaving(true);
    try {
      const res = await PortalSdk.postData('/api/budget/months', {
        companyId,
        month,
        action,
        ...(action === 'close' ? { notes } : { reason }),
      });
      setState(res?.data ?? null);
      setReason('');
      toast.success(
        action === 'close'
          ? `${longMonthName(month)} is closed. Its report is in Reports.`
          : `${longMonthName(month)} is open again.`,
      );
      onChanged();
      if (action === 'close') onClose();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const locked = state?.locked;
  const missing = state?.over.some((o) => !notes[o.categoryId]?.trim());

  return (
    <AdminModal
      open
      onOpenChange={(open) => !open && onClose()}
      size="md"
      icon={locked ? 'lock' : 'lock_clock'}
      title={
        locked
          ? `${longMonthName(month)} is closed`
          : `Close ${longMonthName(month)}`
      }
      description={
        locked
          ? `By ${locked.byName ?? 'an owner'} on ${longDay(locked.at.slice(0, 10))}. Its numbers can’t change.`
          : 'Once closed, its expenses and payments can’t change until an owner reopens it.'
      }
      footer={
        state && !locked ? (
          <>
            <AdminButton tone="ghost" size="sm" onClick={onClose}>
              Not yet
            </AdminButton>
            <AdminButton
              tone="primary"
              size="sm"
              icon="lock"
              loading={saving}
              disabled={!isOver || missing}
              onClick={() => send('close')}
            >
              Close {shortMonth(month)}
            </AdminButton>
          </>
        ) : undefined
      }
    >
      {!state ? (
        <SkeletonRows rows={3} />
      ) : locked ? (
        <div className="flex flex-col gap-4">
          {state.notes.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
                Why it went over
              </p>
              {state.notes.map((n) => (
                <p
                  key={n.categoryId}
                  className="text-sm text-neutral-300 auto-light:text-neutral-700"
                >
                  <span className="font-medium text-neutral-100 auto-light:text-neutral-900">
                    {nameOf(n.categoryId)}:
                  </span>{' '}
                  {n.text}
                </p>
              ))}
            </div>
          )}
          <Field
            label="Reopen it"
            hint="Reopening is kept in the budget’s history with your reason."
          >
            <div className="flex gap-2">
              <TextInput
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why, e.g. a bill came in late"
                maxLength={200}
              />
              <AdminButton
                size="sm"
                tone="ghost"
                icon="lock_open"
                loading={saving}
                disabled={!reason.trim()}
                onClick={() => send('reopen')}
              >
                Reopen
              </AdminButton>
            </div>
          </Field>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="divide-y divide-white/[0.05] auto-light:divide-black/[0.06]">
            <CheckRow
              ok={!state.expenses.withoutBill}
              title={
                state.expenses.count
                  ? `${state.expenses.count} ${state.expenses.count === 1 ? 'expense' : 'expenses'}, ${formatAmount(state.expenses.amount)}`
                  : 'No expenses typed in'
              }
              detail={
                state.expenses.withoutBill
                  ? `${state.expenses.withoutBill} without a bill. Add it in Expenses if you have one.`
                  : state.expenses.count
                    ? 'Each has its bill.'
                    : 'Add any bills from this month before closing.'
              }
            />
            <CheckRow
              ok={!state.unpaid.count}
              title={
                state.unpaid.count
                  ? `${state.unpaid.count} ${state.unpaid.count === 1 ? 'payment' : 'payments'} still to pay, ${formatAmount(state.unpaid.amount)}`
                  : 'Every payment is paid'
              }
              detail={
                state.unpaid.count
                  ? 'They count in the month they’re paid, not this one.'
                  : undefined
              }
            />
            {state.renewals.length > 0 && (
              <CheckRow
                ok={false}
                title={`Did ${state.renewals.length === 1 ? 'this' : 'these'} renew? ${state.renewals.map((r) => r.name).join(', ')}`}
                detail="Mark them in the Overview so they count."
              />
            )}
          </div>

          {state.over.length > 0 ? (
            <div className="flex flex-col gap-3">
              <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
                Over plan: say why in one line
              </p>
              {state.over.map((o) => (
                <Field
                  key={o.categoryId}
                  label={
                    <span className="normal-case tracking-normal">
                      {nameOf(o.categoryId)}{' '}
                      <span className="font-normal text-neutral-500">
                        {formatAmount(o.actual)} of {formatAmount(o.planned)},{' '}
                        {formatAmount(o.actual - o.planned)} over
                      </span>
                    </span>
                  }
                  required
                >
                  <TextInput
                    value={notes[o.categoryId] ?? ''}
                    onChange={(e) =>
                      setNotes((n) => ({
                        ...n,
                        [o.categoryId]: e.target.value,
                      }))
                    }
                    placeholder="e.g. a new laptop for the new hire"
                    maxLength={200}
                  />
                </Field>
              ))}
            </div>
          ) : (
            <CheckRow ok title="Nothing went over its plan" />
          )}
          {!isOver && (
            <p className="text-xs text-amber-300 auto-light:text-amber-700">
              {longMonthName(month)} isn’t over yet.
            </p>
          )}
        </div>
      )}
    </AdminModal>
  );
};

/* --------------------------------- reports --------------------------------- */

const PERIOD_WORD: Record<ReportSummary['period'], string> = {
  month: 'Month',
  quarter: 'Quarter',
  year: 'Year',
};

const vsPlan = (planned: number, actual: number) => {
  if (!planned) return null;
  const left = planned - actual;
  return left >= 0
    ? { tone: 'positive' as const, text: `${formatAmount(left)} under` }
    : { tone: 'warning' as const, text: `${formatAmount(-left)} over` };
};

export const ReportsTab = ({
  companyId,
  openId,
}: {
  companyId: string;
  openId: string | null;
}) => {
  const [list, setList] = useState<ReportSummary[] | null>(null);
  const [open, setOpen] = useState<string | null>(openId);

  const load = useCallback(async () => {
    try {
      const res = await PortalSdk.getData(
        `/api/budget/reports?companyId=${companyId}`,
        null,
      );
      setList(res?.data?.reports ?? []);
    } catch (err) {
      toast.error(errorText(err));
    }
  }, [companyId]);

  useEffect(() => {
    load();
  }, [load]);

  if (!list)
    return (
      <Panel>
        <SkeletonRows rows={4} />
      </Panel>
    );

  return (
    <Panel>
      <PanelHeader
        icon="summarize"
        title="Reports"
        description="Made when a month is closed, and emailed to the owners. A quarter’s and the year’s come with their last month."
      />
      {list.length ? (
        <div className="divide-y divide-white/[0.05] auto-light:divide-black/[0.06]">
          {list.map((r) => {
            const vs = vsPlan(r.planned, r.actual);
            return (
              <button
                key={r.id}
                onClick={() => setOpen(r.id)}
                className="flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-white/[0.03] auto-light:hover:bg-black/[0.03]"
              >
                <Pill
                  tone={r.period === 'month' ? 'neutral' : 'info'}
                  className="w-[64px] justify-center"
                >
                  {PERIOD_WORD[r.period]}
                </Pill>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-neutral-100 auto-light:text-neutral-900">
                    {r.label}
                  </p>
                  <p className="truncate text-xs text-neutral-500">
                    Made {shortDay(r.createdAt.slice(0, 10))}
                  </p>
                </div>
                {vs && <Pill tone={vs.tone}>{vs.text}</Pill>}
                <span className="w-[110px] text-right text-sm font-medium tabular-nums text-neutral-100 auto-light:text-neutral-900">
                  {formatAmount(r.actual)}
                </span>
                <Icon
                  name="chevron_right"
                  className="text-[18px] text-neutral-500"
                />
              </button>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon="summarize"
          title="No reports yet"
          description="Close a month and its report shows here: planned against spent per category, with the reasons for anything over."
        />
      )}
      {open && (
        <ReportDialog
          companyId={companyId}
          id={open}
          onClose={() => setOpen(null)}
        />
      )}
    </Panel>
  );
};

type FullReport = ReportSummary & { report: BudgetReport };

const ReportDialog = ({
  companyId,
  id,
  onClose,
}: {
  companyId: string;
  id: string;
  onClose: () => void;
}) => {
  const [data, setData] = useState<FullReport | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    PortalSdk.getData(
      `/api/budget/reports?companyId=${companyId}&id=${id}`,
      null,
    )
      .then((res) => setData(res?.data ?? null))
      .catch((err) => {
        toast.error(errorText(err));
        closeRef.current();
      });
  }, [companyId, id]);

  const r = data?.report;
  const vs = r ? vsPlan(r.planned, r.actual) : null;
  const changes = r
    ? [...r.rows]
        .map((row) => ({ ...row, change: row.actual - row.before }))
        .filter((row) => row.change !== 0)
        .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
        .slice(0, 3)
    : [];

  return (
    <AdminModal
      open
      onOpenChange={(open) => !open && onClose()}
      size="lg"
      icon="summarize"
      title={r ? r.label : 'Report'}
      description={
        data
          ? `${r!.companyName} · made ${longDay(data.createdAt.slice(0, 10))}`
          : undefined
      }
    >
      {!r ? (
        <SkeletonRows rows={5} />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="text-2xl font-semibold text-white auto-light:text-neutral-950">
              {formatAmount(r.actual)}
            </p>
            <p className="text-sm text-neutral-400 auto-light:text-neutral-600">
              spent
              {r.planned ? ` of ${formatAmount(r.planned)} planned` : ''}
            </p>
            {vs && <Pill tone={vs.tone}>{vs.text}</Pill>}
          </div>

          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-neutral-500">
                <th className="pb-2 font-medium">Category</th>
                <th className="pb-2 text-right font-medium">Planned</th>
                <th className="pb-2 text-right font-medium">Spent</th>
                <th className="pb-2 text-right font-medium">
                  {r.beforeLabel.length > 14 ? 'Before' : r.beforeLabel}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] auto-light:divide-black/[0.06]">
              {r.rows.map((row) => {
                const over = row.planned > 0 && row.actual > row.planned;
                return (
                  <tr key={row.categoryId} className="align-top">
                    <td className="py-2 pr-3">
                      <p className="text-neutral-200 auto-light:text-neutral-800">
                        {row.name}
                      </p>
                      {row.note && (
                        <p className="text-xs text-neutral-500">{row.note}</p>
                      )}
                    </td>
                    <td className="py-2 text-right tabular-nums text-neutral-500">
                      {row.planned ? formatAmount(row.planned) : '–'}
                    </td>
                    <td
                      className={cn(
                        'py-2 text-right font-medium tabular-nums',
                        over
                          ? 'text-amber-300 auto-light:text-amber-700'
                          : 'text-neutral-100 auto-light:text-neutral-900',
                      )}
                    >
                      {formatAmount(row.actual)}
                    </td>
                    <td className="py-2 text-right tabular-nums text-neutral-500">
                      {formatAmount(row.before)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="grid gap-3 sm:grid-cols-3">
            <Fact
              label={`vs ${r.beforeLabel}`}
              lines={
                changes.length
                  ? changes.map(
                      (c) =>
                        `${c.name} ${c.change > 0 ? '+' : '−'}${formatAmount(Math.abs(c.change))}`,
                    )
                  : ['None']
              }
            />
            <Fact
              label="People"
              lines={[
                formatAmount(r.people.actual),
                `${r.people.share}% of the spending`,
              ]}
            />
            <Fact
              label="Cash"
              lines={
                r.cash.balance !== null
                  ? [
                      `${formatAmount(r.cash.balance)} on 1 ${r.cash.balanceOn ? monthName(r.cash.balanceOn, true) : ''}`,
                      r.cash.runway !== null
                        ? `${r.cash.runway} months of runway`
                        : 'Runway needs 3 months of spending',
                    ]
                  : ['No balance typed in']
              }
            />
          </div>
        </div>
      )}
    </AdminModal>
  );
};

const Fact = ({ label, lines }: { label: string; lines: string[] }) => (
  <div className="rounded-xl border border-white/[0.07] bg-neutral-900/40 p-3 auto-light:border-black/[0.088] auto-light:bg-white/40">
    <p className="mb-1 truncate text-[11px] font-medium uppercase tracking-wider text-neutral-500">
      {label}
    </p>
    {lines.map((l, i) => (
      <p
        key={i}
        className={cn(
          'truncate text-sm',
          i === 0
            ? 'text-neutral-100 auto-light:text-neutral-900'
            : 'text-neutral-400 auto-light:text-neutral-600',
        )}
      >
        {l}
      </p>
    ))}
  </div>
);

/* --------------------------------- history --------------------------------- */

const AREAS: Array<{ value: HistoryArea | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'plan', label: 'Plan' },
  { value: 'expense', label: 'Expenses' },
  { value: 'subscription', label: 'Subscriptions' },
  { value: 'cash', label: 'Cash' },
  { value: 'month', label: 'Months' },
  { value: 'category', label: 'Categories' },
];

const AREA_ICON: Record<HistoryArea, string> = {
  plan: 'event_note',
  expense: 'receipt_long',
  subscription: 'autorenew',
  cash: 'account_balance',
  month: 'lock',
  category: 'category',
};

export const HistoryDialog = ({
  companyId,
  onClose,
}: {
  companyId: string;
  onClose: () => void;
}) => {
  const [area, setArea] = useState<HistoryArea | 'all'>('all');
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (before?: string) => {
      setBusy(true);
      try {
        const q = `companyId=${companyId}${area !== 'all' ? `&area=${area}` : ''}${before ? `&before=${encodeURIComponent(before)}` : ''}`;
        const res = await PortalSdk.getData(`/api/budget/history?${q}`, null);
        const page: HistoryEntry[] = res?.data?.entries ?? [];
        setEntries((list) => (before ? [...(list ?? []), ...page] : page));
        setMore(!!res?.data?.more);
      } catch (err) {
        toast.error(errorText(err));
      } finally {
        setBusy(false);
      }
    },
    [companyId, area],
  );

  useEffect(() => {
    setEntries(null);
    load();
  }, [load]);

  return (
    <AdminModal
      open
      onOpenChange={(open) => !open && onClose()}
      size="md"
      icon="history"
      title="Budget history"
      description="Every change, who made it and when."
    >
      <div className="flex flex-col gap-4">
        <div className="custom-scrollbar -mx-1 overflow-x-auto px-1">
          <Segmented<HistoryArea | 'all'>
            value={area}
            onChange={setArea}
            options={AREAS}
          />
        </div>
        {!entries ? (
          <SkeletonRows rows={4} />
        ) : entries.length ? (
          <ol className="flex flex-col gap-3">
            {entries.map((e) => (
              <li key={e.id} className="flex gap-3 text-sm">
                <Icon
                  name={AREA_ICON[e.area]}
                  className="mt-0.5 text-[16px] text-neutral-500"
                />
                <div className="min-w-0">
                  <p className="text-neutral-200 auto-light:text-neutral-800">
                    {e.text}
                  </p>
                  <p className="text-xs text-neutral-500">
                    {[
                      e.byName ?? 'The Portal',
                      longDay(e.at.slice(0, 10)),
                    ].join(' · ')}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-6 text-center text-sm text-neutral-500">
            Nothing changed here yet.
          </p>
        )}
        {more && entries && (
          <AdminButton
            size="sm"
            tone="ghost"
            loading={busy}
            onClick={() => load(entries[entries.length - 1]?.at)}
          >
            Show older
          </AdminButton>
        )}
      </div>
    </AdminModal>
  );
};
