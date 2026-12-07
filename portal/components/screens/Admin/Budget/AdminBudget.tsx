'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import {
  addMonths,
  type BudgetPeriod,
  fyLabel,
  fyStart,
  type PeriodRange,
  shiftPeriod,
} from '@/lib/budget/periods';
import {
  type AllCompaniesView,
  type BudgetView,
  type CategoryLine,
  expenseBillUrl,
  type ExpenseView,
  monthIndexes,
  plannedIn,
  shortRupees,
  SUB_CYCLE_MONTHS,
  SUB_CYCLE_PER,
  type SubscriptionView,
  type UpcomingItem,
} from '@/lib/budget/types';
import { dueWords, longDay, shortDay } from '@/lib/payments/schedule';
import { formatAmount } from '@/lib/payments/types';
import { cn } from '@/lib/utils';
import { useWorkspace } from '@/utils/hooks/useWorkspace';
import { PortalSdk } from '@/utils/services/PortalSdk';

import {
  AdminButton,
  EmptyState,
  Icon,
  IconAction,
  NativeSelect,
  Panel,
  PanelHeader,
  Pill,
  Segmented,
  SkeletonRows,
  StatCard,
} from '../shared/AdminUI';
import { errorText, NeedsCompany } from '../Workspace/shared';
import { CashTab } from './CashView';
import { CategoriesDialog } from './CategoriesDialog';
import { ExpenseDialog } from './ExpenseDialog';
import { MonthChart } from './MonthChart';
import {
  CloseBanner,
  CloseDialog,
  HistoryDialog,
  monthToClose,
  ReportsTab,
} from './MonthsView';
import { PlanTab } from './PlanView';
import {
  categoryName,
  DUE_BG,
  Legend,
  PLAN_BG,
  SPENT_BG,
  viewOf,
} from './shared';
import { RenewDialog, SubscriptionDialog } from './SubscriptionDialogs';

/*
 * Admin > Administration > Budget, for company owners only.
 *   Overview       spent, still to pay and planned for the month, quarter
 *                  or year, the year month by month, what's coming up,
 *                  categories against their plan
 *   Plan           the year's plan per category, the people forecast and
 *                  planned hires, approval and revisions
 *   Expenses       bills and other spending typed in, with their bills
 *   Subscriptions  what renews, and when
 *   Cash           the bank balance typed in each month, burn and runway
 *   Reports        made when a month is closed
 * Months are closed (locked) once over; History lists every change.
 * With more than one company, "All companies" puts them side by side.
 */

type View =
  | 'overview'
  | 'plan'
  | 'expenses'
  | 'subscriptions'
  | 'cash'
  | 'reports';
const VIEWS: View[] = [
  'overview',
  'plan',
  'expenses',
  'subscriptions',
  'cash',
  'reports',
];
const ALL = 'all';

export const AdminBudget = ({
  selectedCompanyId,
  onSelectCompany,
}: {
  selectedCompanyId: string | null;
  onSelectCompany: (companyId: string) => void;
}) => {
  const { workCompanies } = useWorkspace();
  const owned = workCompanies.filter(
    (c) => !c.company.isPersonal && !!c.member?.roleKeys?.includes('owner'),
  );
  const [showAll, setShowAll] = useState(false);
  const companyId = owned.some((c) => c.company.id === selectedCompanyId)
    ? selectedCompanyId
    : (owned[0]?.company.id ?? null);

  const [view, setView] = useState<View>('overview');
  const [closing, setClosing] = useState<string | null>(null);
  const [report, setReport] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  // Links from notifications, tasks and emails open a view or a dialog:
  // ?view=cash, ?close=2026-11-01, ?view=reports&report=<id>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const asked = params.get('view');
    if (VIEWS.includes(asked as View)) setView(asked as View);
    const close = params.get('close');
    if (close && /^\d{4}-\d{2}-01$/.test(close)) setClosing(close);
    setReport(params.get('report'));
  }, []);
  const [planFy, setPlanFy] = useState<string | null>(null);
  const [period, setPeriod] = useState<BudgetPeriod>('month');
  const [at, setAt] = useState<string | null>(null);
  const [data, setData] = useState<BudgetView | null>(null);
  const [all, setAll] = useState<AllCompaniesView | null>(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<ExpenseView | 'new' | null>(null);
  const [editingSub, setEditingSub] = useState<SubscriptionView | 'new' | null>(
    null,
  );
  const [renewing, setRenewing] = useState<SubscriptionView | null>(null);
  const [editingCategories, setEditingCategories] = useState(false);

  const load = useCallback(async () => {
    if (!companyId && !showAll) return;
    setLoading(true);
    const q = `period=${period}${at ? `&at=${at}` : ''}`;
    try {
      if (showAll) {
        const res = await PortalSdk.getData(`/api/budget?all=1&${q}`, null);
        setAll(res?.data ?? null);
      } else {
        const res = await PortalSdk.getData(
          `/api/budget?companyId=${companyId}&${q}`,
          null,
        );
        setData(res?.data ?? null);
      }
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [companyId, showAll, period, at]);

  useEffect(() => {
    load();
  }, [load]);

  // A new company starts empty rather than showing the last one's numbers.
  useEffect(() => {
    setData(null);
  }, [companyId]);

  const range: PeriodRange | null = (showAll ? all : data)?.range ?? null;
  const today = (showAll ? all : data)?.today ?? null;

  if (!owned.length)
    return (
      <NeedsCompany text="The budget is for company owners. Ask an owner to show you." />
    );

  const step = (n: number) => {
    if (!range) return;
    setAt(shiftPeriod(range.period, range.from, n).from);
  };
  const isNow = !!range && !!today && today >= range.from && today <= range.to;
  const timed =
    showAll || (view !== 'plan' && view !== 'cash' && view !== 'reports');
  // The plan's year follows the period on screen until it is moved itself.
  const fy = planFy ?? (range ? fyStart(range.from) : null);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect
            aria-label="Company"
            value={showAll ? ALL : (companyId ?? '')}
            onChange={(e) => {
              if (e.target.value === ALL) setShowAll(true);
              else {
                setShowAll(false);
                onSelectCompany(e.target.value);
              }
            }}
            className="min-w-[200px]"
          >
            {owned.map(({ company }) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
            {owned.length > 1 && <option value={ALL}>All companies</option>}
          </NativeSelect>
          {!showAll && data && (
            <AdminButton size="sm" icon="add" onClick={() => setEditing('new')}>
              Add an expense
            </AdminButton>
          )}
        </div>
        {!timed && view === 'plan' && fy && (
          <div className="flex items-center gap-0.5 rounded-lg border border-white/[0.07] bg-neutral-900/60 p-1 auto-light:border-black/[0.088] auto-light:bg-white/60">
            <IconAction
              icon="chevron_left"
              label="The year before"
              onClick={() => setPlanFy(addMonths(fy, -12))}
            />
            <span className="min-w-[110px] px-1 text-center text-xs font-medium text-neutral-200 auto-light:text-neutral-800">
              {fyLabel(fy)}
            </span>
            <IconAction
              icon="chevron_right"
              label="The year after"
              onClick={() => setPlanFy(addMonths(fy, 12))}
            />
          </div>
        )}
        <div
          className={cn(
            'flex flex-wrap items-center gap-2',
            !timed && 'hidden',
          )}
        >
          <Segmented<BudgetPeriod>
            value={period}
            onChange={(p) => {
              setPeriod(p);
              if (range) setAt(range.from);
            }}
            options={[
              { value: 'month', label: 'Month' },
              { value: 'quarter', label: 'Quarter' },
              { value: 'year', label: 'Year' },
            ]}
          />
          <div className="flex items-center gap-0.5 rounded-lg border border-white/[0.07] bg-neutral-900/60 p-1 auto-light:border-black/[0.088] auto-light:bg-white/60">
            <IconAction
              icon="chevron_left"
              label="Before"
              onClick={() => step(-1)}
            />
            <span className="min-w-[150px] px-1 text-center text-xs font-medium text-neutral-200 auto-light:text-neutral-800">
              {range?.label ?? '…'}
            </span>
            <IconAction
              icon="chevron_right"
              label="After"
              onClick={() => step(1)}
            />
          </div>
          {!isNow && range && (
            <AdminButton size="sm" tone="ghost" onClick={() => setAt(null)}>
              Today
            </AdminButton>
          )}
          {!showAll && data && range && (
            <AdminButton
              size="sm"
              tone="ghost"
              icon="download"
              title={`A zip of ${range.label} for the accountant: spending, a summary against the plan, and the bills`}
              onClick={() => {
                window.location.href = `/api/budget/export?companyId=${data.companyId}&period=${range.period}&at=${range.from}`;
              }}
            >
              Export
            </AdminButton>
          )}
        </div>
      </div>

      {showAll ? (
        all ? (
          <AllCompanies
            data={all}
            onOpen={(id) => {
              setShowAll(false);
              onSelectCompany(id);
            }}
          />
        ) : (
          <Panel>
            <SkeletonRows rows={3} />
          </Panel>
        )
      ) : !data ? (
        <Panel>
          <SkeletonRows rows={4} />
        </Panel>
      ) : (
        <div
          className={cn(
            'flex flex-col gap-5 transition-opacity',
            loading && 'opacity-60',
          )}
        >
          <Waiting
            subs={data.subscriptions.filter((s) => s.waiting)}
            onRenewed={setRenewing}
            onSkipped={async (s) => {
              try {
                const res = await PortalSdk.postData(
                  `/api/budget/subscriptions/${s.id}`,
                  {
                    companyId: data.companyId,
                    action: 'skipped',
                    view: viewOf(data),
                  },
                );
                setData(res?.data);
                toast.success(`${s.name}: skipped this renewal.`);
              } catch (err) {
                toast.error(errorText(err));
              }
            }}
          />

          <div className="flex items-center justify-between gap-3">
            <Segmented<View>
              value={view}
              onChange={setView}
              options={[
                { value: 'overview', label: 'Overview', icon: 'insights' },
                { value: 'plan', label: 'Plan', icon: 'event_note' },
                {
                  value: 'expenses',
                  label: 'Expenses',
                  icon: 'receipt_long',
                  count: data.expenses.length,
                },
                {
                  value: 'subscriptions',
                  label: 'Subscriptions',
                  icon: 'autorenew',
                  count: data.subscriptions.filter((s) => s.active).length,
                },
                { value: 'cash', label: 'Cash', icon: 'account_balance' },
                { value: 'reports', label: 'Reports', icon: 'summarize' },
              ]}
            />
            <div className="flex items-center gap-2">
              {view === 'overview' &&
                data.range.period === 'month' &&
                data.closed.includes(data.range.from) && (
                  <button onClick={() => setClosing(data.range.from)}>
                    <Pill icon="lock">Closed</Pill>
                  </button>
                )}
              <AdminButton
                size="sm"
                tone="ghost"
                icon="history"
                onClick={() => setHistory(true)}
              >
                History
              </AdminButton>
            </div>
          </div>

          {view === 'overview' && monthToClose(data) && (
            <CloseBanner
              month={monthToClose(data)!}
              onOpen={() => setClosing(monthToClose(data))}
            />
          )}

          {view === 'overview' ? (
            <Overview
              data={data}
              onPickMonth={(month) => {
                setPeriod('month');
                setAt(month);
              }}
              onEditCategories={() => setEditingCategories(true)}
              onOpenPlan={() => {
                setPlanFy(data.fy.start);
                setView('plan');
              }}
            />
          ) : view === 'plan' ? (
            <PlanTab
              companyId={data.companyId}
              fy={fy ?? data.fy.start}
              onChanged={load}
            />
          ) : view === 'cash' ? (
            <CashTab companyId={data.companyId} />
          ) : view === 'reports' ? (
            <ReportsTab companyId={data.companyId} openId={report} />
          ) : view === 'expenses' ? (
            <ExpenseList
              data={data}
              onOpen={setEditing}
              onAdd={() => setEditing('new')}
            />
          ) : (
            <SubscriptionList
              data={data}
              onOpen={setEditingSub}
              onAdd={() => setEditingSub('new')}
            />
          )}

          {data.otherCurrencies.length > 0 && (
            <p className="flex items-center gap-1.5 px-1 text-xs text-neutral-500">
              <Icon name="info" className="text-[16px]" />
              Left out of the sums, not being in rupees:{' '}
              {data.otherCurrencies
                .map(
                  (o) =>
                    `${o.count} ${o.count === 1 ? 'payment' : 'payments'} in ${o.currency} (${formatAmount(o.amount, o.currency)})`,
                )
                .join(', ')}
              .
            </p>
          )}
        </div>
      )}

      {data && editing && (
        <ExpenseDialog
          data={data}
          expense={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={(next) => {
            setData(next);
            setEditing(null);
          }}
        />
      )}
      {data && editingSub && (
        <SubscriptionDialog
          data={data}
          sub={editingSub === 'new' ? null : editingSub}
          onClose={() => setEditingSub(null)}
          onDone={(next) => {
            setData(next);
            setEditingSub(null);
          }}
        />
      )}
      {data && renewing && (
        <RenewDialog
          data={data}
          sub={renewing}
          onClose={() => setRenewing(null)}
          onDone={(next) => {
            setData(next);
            setRenewing(null);
          }}
        />
      )}
      {data && closing && (
        <CloseDialog
          companyId={data.companyId}
          month={closing}
          today={data.today}
          categories={data.categories}
          onClose={() => setClosing(null)}
          onChanged={load}
        />
      )}
      {data && history && (
        <HistoryDialog
          companyId={data.companyId}
          onClose={() => setHistory(false)}
        />
      )}
      {data && editingCategories && (
        <CategoriesDialog
          data={data}
          onClose={() => setEditingCategories(false)}
          onChanged={setData}
        />
      )}
    </div>
  );
};

/* --------------------------------- overview -------------------------------- */

const Overview = ({
  data,
  onPickMonth,
  onEditCategories,
  onOpenPlan,
}: {
  data: BudgetView;
  onPickMonth: (month: string) => void;
  onEditCategories: () => void;
  onOpenPlan: () => void;
}) => {
  const { spent, committed } = data.totals;
  const over = data.range.to < data.today;
  const months = monthIndexes(data.fy.start, data.range.from, data.range.to);
  const hasPlan = !!data.plan?.lines.length;
  const planned = hasPlan ? plannedIn(data.plan!.lines, months) : 0;
  const left = planned - spent - committed;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon="payments"
          tone="info"
          label="Spent"
          value={formatAmount(spent)}
          hint={`in ${data.range.label}`}
        />
        <StatCard
          icon="schedule"
          tone="warning"
          label="Still to pay"
          value={formatAmount(committed)}
          hint={
            over
              ? 'nothing left: this period is over'
              : `due by ${longDay(data.range.to)}`
          }
        />
        {hasPlan ? (
          <>
            <StatCard
              icon="event_note"
              label="Planned"
              value={formatAmount(planned)}
              hint={
                data.plan!.status === 'DRAFT'
                  ? 'from the draft plan'
                  : data.plan!.revised
                    ? 'from the revised plan'
                    : 'from the approved plan'
              }
              onClick={onOpenPlan}
            />
            <StatCard
              icon={left < 0 ? 'error' : 'savings'}
              tone={left < 0 ? 'danger' : 'positive'}
              label={left < 0 ? 'Over plan' : 'Left'}
              value={formatAmount(Math.abs(left))}
              hint={
                left < 0
                  ? 'spent and still to pay, past the plan'
                  : `${planned ? Math.round((left / planned) * 100) : 0}% of the plan`
              }
            />
          </>
        ) : (
          <>
            <StatCard
              icon="functions"
              label="Expected total"
              value={formatAmount(spent + committed)}
              hint="spent and still to pay"
            />
            <StatCard
              icon="event_note"
              label="Planned"
              value="No plan yet"
              hint={`Make one for ${data.fy.label}`}
              onClick={onOpenPlan}
            />
          </>
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <MonthChart data={data} onPickMonth={onPickMonth} />
        </div>
        <ComingUp data={data} />
      </div>

      <CategoryPanel data={data} onEdit={onEditCategories} />
    </>
  );
};

/** Subscriptions whose renewal date has come: did they renew? */
const Waiting = ({
  subs,
  onRenewed,
  onSkipped,
}: {
  subs: SubscriptionView[];
  onRenewed: (s: SubscriptionView) => void;
  onSkipped: (s: SubscriptionView) => void;
}) => {
  if (!subs.length) return null;
  return (
    <Panel className="border-amber-500/25">
      <PanelHeader
        icon="autorenew"
        title={subs.length === 1 ? 'Did this renew?' : 'Did these renew?'}
        description="Each counts as still to pay until you say. Renewed puts it on the budget as spent."
      />
      <div className="divide-y divide-white/[0.05] auto-light:divide-black/[0.06]">
        {subs.map((s) => (
          <div
            key={s.id}
            className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-neutral-100 auto-light:text-neutral-900">
                {s.name}
              </p>
              <p className="text-xs text-neutral-500">
                {formatAmount(s.amount)}, due {longDay(s.nextOn)}
              </p>
            </div>
            <AdminButton size="sm" tone="ghost" onClick={() => onSkipped(s)}>
              Didn’t renew
            </AdminButton>
            <AdminButton
              size="sm"
              tone="primary"
              icon="check"
              onClick={() => onRenewed(s)}
            >
              Renewed
            </AdminButton>
          </div>
        ))}
      </div>
    </Panel>
  );
};

const UPCOMING_ICON: Record<UpcomingItem['kind'], string> = {
  pay: 'payments',
  monday: 'event_repeat',
  renewal: 'autorenew',
};

const ComingUp = ({ data }: { data: BudgetView }) => {
  const total = data.upcoming.reduce((s, i) => s + i.amount, 0);
  return (
    <Panel className="flex flex-col">
      <PanelHeader
        title="Next 30 days"
        description={
          data.upcoming.length
            ? `${formatAmount(total)} to pay`
            : 'Pay dates, Monday payments and renewals'
        }
      />
      {data.upcoming.length ? (
        <div className="custom-scrollbar max-h-[236px] divide-y divide-white/[0.05] overflow-y-auto auto-light:divide-black/[0.06]">
          {data.upcoming.map((item, i) => {
            const late = item.on < data.today;
            return (
              <div
                key={`${item.kind}-${item.on}-${i}`}
                className="flex items-center gap-3 px-5 py-2.5"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-[17px] text-neutral-400 auto-light:bg-black/[0.05]">
                  <Icon name={UPCOMING_ICON[item.kind]} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-neutral-200 auto-light:text-neutral-800">
                    {item.title}
                  </p>
                  <p className="truncate text-xs text-neutral-500">
                    {late ? (
                      <span className="text-amber-300 auto-light:text-amber-700">
                        Late, was {shortDay(item.on)}
                      </span>
                    ) : (
                      dueWords(item.on, data.today)
                    )}
                    {item.detail && ` · ${item.detail}`}
                  </p>
                </div>
                <span className="text-sm font-medium tabular-nums text-neutral-100 auto-light:text-neutral-900">
                  {formatAmount(item.amount)}
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon="event_available"
          title="Nothing due"
          description="Pay dates show here once pay is set up in Payments."
        />
      )}
    </Panel>
  );
};

/* -------------------------------- categories ------------------------------- */

const CategoryPanel = ({
  data,
  onEdit,
}: {
  data: BudgetView;
  onEdit: () => void;
}) => {
  const [open, setOpen] = useState<string | null>(null);
  const byId = useMemo(
    () => new Map(data.lines.map((l) => [l.categoryId, l])),
    [data.lines],
  );
  const months = monthIndexes(data.fy.start, data.range.from, data.range.to);
  const plannedFor = (id: string) => {
    const line = data.plan?.lines.find((l) => l.categoryId === id);
    return line ? plannedIn([line], months) : 0;
  };
  const hasPlan = !!data.plan?.lines.length;
  const zero = { spent: 0, committed: 0 };
  const rows = data.categories
    .filter((c) => !c.parentId)
    .map((top) => {
      const subs = data.categories
        .filter((c) => c.parentId === top.id)
        .map((s) => ({ cat: s, ...(byId.get(s.id) ?? zero) }))
        .filter((s) => s.spent + s.committed > 0);
      const own = byId.get(top.id) ?? zero;
      return {
        cat: top,
        own,
        subs,
        spent: own.spent + subs.reduce((t, s) => t + s.spent, 0),
        committed: own.committed + subs.reduce((t, s) => t + s.committed, 0),
        planned: plannedFor(top.id),
      };
    })
    .filter((r) => r.spent + r.committed + r.planned > 0)
    .sort(
      (a, b) =>
        b.spent + b.committed - (a.spent + a.committed) ||
        b.planned - a.planned,
    );
  // Money in a category that has since gone (rare): shown, not lost.
  const known = new Set(data.categories.map((c) => c.id));
  const lost = data.lines
    .filter((l) => !known.has(l.categoryId))
    .reduce<CategoryLine>(
      (t, l) => ({
        categoryId: '',
        spent: t.spent + l.spent,
        committed: t.committed + l.committed,
      }),
      { categoryId: '', spent: 0, committed: 0 },
    );
  const max = Math.max(
    1,
    ...rows.map((r) => Math.max(r.spent + r.committed, r.planned)),
  );
  const allSpent = rows.reduce((t, r) => t + r.spent, 0) + lost.spent;
  const empty =
    data.categories.filter((c) => !c.parentId && !c.archived).length -
    rows.length;

  return (
    <Panel>
      <PanelHeader
        title={`Where it goes, ${data.range.label}`}
        description={
          rows.length
            ? `${rows.length} ${rows.length === 1 ? 'category' : 'categories'} with money in them${hasPlan ? ' or planned' : ''}${empty > 0 ? `, ${empty} with nothing yet` : ''}.`
            : 'Nothing spent or due yet.'
        }
        actions={
          <>
            <Legend planned={hasPlan} />
            <AdminButton size="sm" icon="category" onClick={onEdit}>
              Categories
            </AdminButton>
          </>
        }
      />
      {rows.length ? (
        <div className="flex flex-col py-2">
          {rows.map((r) => (
            <div key={r.cat.id}>
              <CategoryBarRow
                name={r.cat.name}
                spent={r.spent}
                committed={r.committed}
                planned={hasPlan ? r.planned : null}
                max={max}
                share={allSpent ? r.spent / allSpent : 0}
                expandable={r.subs.length > 0}
                expanded={open === r.cat.id}
                onToggle={() =>
                  setOpen((o) => (o === r.cat.id ? null : r.cat.id))
                }
              />
              {open === r.cat.id && (
                <div className="pb-1">
                  {(r.own.spent + r.own.committed > 0
                    ? [
                        {
                          cat: { ...r.cat, name: 'General' },
                          ...r.own,
                        },
                      ]
                    : []
                  )
                    .concat(r.subs)
                    .map((s) => (
                      <CategoryBarRow
                        key={s.cat.id}
                        sub
                        name={s.cat.name}
                        spent={s.spent}
                        committed={s.committed}
                        max={max}
                        share={allSpent ? s.spent / allSpent : 0}
                      />
                    ))}
                </div>
              )}
            </div>
          ))}
          {lost.spent + lost.committed > 0 && (
            <CategoryBarRow
              name="No category"
              spent={lost.spent}
              committed={lost.committed}
              max={max}
              share={allSpent ? lost.spent / allSpent : 0}
            />
          )}
        </div>
      ) : (
        <EmptyState
          icon="donut_small"
          title="Nothing here yet"
          description="Pay marked paid in Payments, claims, expenses and subscriptions all land in their categories."
        />
      )}
    </Panel>
  );
};

const CategoryBarRow = ({
  name,
  spent,
  committed,
  planned = null,
  max,
  share,
  sub,
  expandable,
  expanded,
  onToggle,
}: {
  name: string;
  spent: number;
  committed: number;
  /** The plan for this period; null when there is no plan to show. */
  planned?: number | null;
  max: number;
  share: number;
  sub?: boolean;
  expandable?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
}) => {
  const spentPct = (spent / max) * 100;
  const duePct = (committed / max) * 100;
  const overBy = planned ? spent + committed - planned : 0;
  const Wrapper = expandable ? 'button' : 'div';
  const second = [
    committed > 0 && `+${shortRupees(committed)} to pay`,
    planned !== null &&
      (planned ? `of ${shortRupees(planned)}` : 'not planned'),
  ].filter(Boolean);
  return (
    <Wrapper
      type={expandable ? 'button' : undefined}
      onClick={expandable ? onToggle : undefined}
      aria-expanded={expandable ? expanded : undefined}
      title={`${name}: spent ${formatAmount(spent)}${committed ? `, still to pay ${formatAmount(committed)}` : ''}${planned ? `, planned ${formatAmount(planned)}` : ''}`}
      className={cn(
        'grid w-full grid-cols-[minmax(120px,200px)_1fr_auto] items-center gap-4 px-5 py-2 text-left',
        expandable && 'hover:bg-white/[0.03] auto-light:hover:bg-black/[0.03]',
      )}
    >
      <span
        className={cn(
          'flex min-w-0 items-center gap-1 text-sm',
          sub
            ? 'pl-5 text-neutral-400 auto-light:text-neutral-600'
            : 'text-neutral-200 auto-light:text-neutral-800',
        )}
      >
        <span className="truncate">{name}</span>
        {expandable && (
          <Icon
            name={expanded ? 'expand_less' : 'expand_more'}
            className="text-[16px] text-neutral-500"
          />
        )}
      </span>
      <span
        className={cn(
          'relative flex items-center gap-0.5',
          sub ? 'h-1.5' : 'h-2',
        )}
      >
        {spent > 0 && (
          <span
            className={cn('h-full rounded-full', SPENT_BG)}
            style={{ width: `${spentPct}%` }}
          />
        )}
        {committed > 0 && (
          <span
            className={cn('h-full rounded-full', DUE_BG)}
            style={{ width: `${duePct}%` }}
          />
        )}
        {!!planned && (
          // The plan's tick, ringed in the surface so it stays clear of the bar.
          <span
            aria-hidden
            className={cn(
              'absolute top-1/2 h-4 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[#141414] auto-light:ring-white',
              PLAN_BG,
            )}
            style={{ left: `${(planned / max) * 100}%` }}
          />
        )}
      </span>
      <span className="w-[150px] text-right">
        <span className="block text-sm font-medium tabular-nums text-neutral-100 auto-light:text-neutral-900">
          {formatAmount(spent)}
        </span>
        {overBy > 0 ? (
          <span className="block text-[11px] tabular-nums text-amber-300 auto-light:text-amber-700">
            {shortRupees(overBy)} over plan
          </span>
        ) : (
          <span className="block text-[11px] tabular-nums text-neutral-500">
            {second.length
              ? second.join(' · ')
              : `${Math.round(share * 100)}% of spent`}
          </span>
        )}
      </span>
    </Wrapper>
  );
};

/* --------------------------------- expenses -------------------------------- */

const ExpenseList = ({
  data,
  onOpen,
  onAdd,
}: {
  data: BudgetView;
  onOpen: (e: ExpenseView) => void;
  onAdd: () => void;
}) => {
  const total = data.expenses.reduce((s, e) => s + e.amount, 0);
  return (
    <Panel>
      <PanelHeader
        title={`Expenses, ${data.range.label}`}
        description={
          data.expenses.length
            ? `${data.expenses.length} for ${formatAmount(total)}. Pay and claims come from Payments and aren't listed here.`
            : 'Bills and other spending. Pay and claims come from Payments on their own.'
        }
        actions={
          <AdminButton size="sm" icon="add" onClick={onAdd}>
            Add an expense
          </AdminButton>
        }
      />
      {data.expenses.length ? (
        <div className="divide-y divide-white/[0.05] auto-light:divide-black/[0.06]">
          {data.expenses.map((e) => (
            <div
              key={e.id}
              role="button"
              tabIndex={0}
              onClick={() => onOpen(e)}
              onKeyDown={(k) => k.key === 'Enter' && onOpen(e)}
              className="flex cursor-pointer items-center gap-3 px-5 py-3 hover:bg-white/[0.03] auto-light:hover:bg-black/[0.03]"
            >
              <span className="w-16 shrink-0 text-xs tabular-nums text-neutral-500">
                {shortDay(e.spentOn)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-neutral-100 auto-light:text-neutral-900">
                  {e.title}
                </p>
                <p className="truncate text-xs text-neutral-500">
                  {[e.vendor, categoryName(data.categories, e.categoryId)]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              {e.subscriptionId && <Pill icon="autorenew">Renewal</Pill>}
              {e.bill && (
                <IconAction
                  icon="description"
                  label="Open the bill"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    window.open(expenseBillUrl(e.id), '_blank');
                  }}
                />
              )}
              <span className="w-24 text-right text-sm font-medium tabular-nums text-neutral-100 auto-light:text-neutral-900">
                {formatAmount(e.amount)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon="receipt_long"
          title="No expenses in this period"
          description={
            data.canReadBills
              ? 'Add one with a photo of the bill and Claude fills in the rest.'
              : 'Add a bill or anything else the company paid for.'
          }
          action={
            <AdminButton size="sm" icon="add" onClick={onAdd}>
              Add an expense
            </AdminButton>
          }
        />
      )}
    </Panel>
  );
};

/* ------------------------------- subscriptions ----------------------------- */

const SubscriptionList = ({
  data,
  onOpen,
  onAdd,
}: {
  data: BudgetView;
  onOpen: (s: SubscriptionView) => void;
  onAdd: () => void;
}) => {
  const active = data.subscriptions.filter((s) => s.active);
  const monthly = active.reduce(
    (t, s) => t + s.amount / SUB_CYCLE_MONTHS[s.cycle],
    0,
  );
  return (
    <Panel>
      <PanelHeader
        title="Subscriptions"
        description={
          active.length
            ? `${active.length} running, about ${formatAmount(monthly)} a month together.`
            : 'Tools and services that renew. Each renewal shows as still to pay until it is marked renewed.'
        }
        actions={
          <AdminButton size="sm" icon="add" onClick={onAdd}>
            Add a subscription
          </AdminButton>
        }
      />
      {data.subscriptions.length ? (
        <div className="divide-y divide-white/[0.05] auto-light:divide-black/[0.06]">
          {data.subscriptions.map((s) => (
            <div
              key={s.id}
              role="button"
              tabIndex={0}
              onClick={() => onOpen(s)}
              onKeyDown={(k) => k.key === 'Enter' && onOpen(s)}
              className={cn(
                'flex cursor-pointer items-center gap-3 px-5 py-3 hover:bg-white/[0.03] auto-light:hover:bg-black/[0.03]',
                !s.active && 'opacity-60',
              )}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-[17px] text-neutral-400 auto-light:bg-black/[0.05]">
                <Icon name="autorenew" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-neutral-100 auto-light:text-neutral-900">
                  {s.name}
                </p>
                <p className="truncate text-xs text-neutral-500">
                  {[s.vendor, categoryName(data.categories, s.categoryId)]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              {!s.active ? (
                <Pill>Stopped</Pill>
              ) : s.waiting ? (
                <Pill tone="warning" icon="help">
                  Did it renew?
                </Pill>
              ) : (
                <span className="hidden text-xs text-neutral-500 sm:block">
                  Renews {dueWords(s.nextOn, data.today).toLowerCase()}
                </span>
              )}
              <span className="w-36 text-right">
                <span className="block text-sm font-medium tabular-nums text-neutral-100 auto-light:text-neutral-900">
                  {formatAmount(s.amount)}
                </span>
                <span className="block text-[11px] text-neutral-500">
                  {SUB_CYCLE_PER[s.cycle]}
                </span>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon="autorenew"
          title="No subscriptions yet"
          description="Add the tools the company pays for, like Google Workspace or Figma, so renewals are never a surprise."
          action={
            <AdminButton size="sm" icon="add" onClick={onAdd}>
              Add a subscription
            </AdminButton>
          }
        />
      )}
    </Panel>
  );
};

/* ------------------------------- all companies ----------------------------- */

const AllCompanies = ({
  data,
  onOpen,
}: {
  data: AllCompaniesView;
  onOpen: (companyId: string) => void;
}) => (
  <div className="flex flex-col gap-5">
    <div className="grid gap-3 sm:grid-cols-3">
      <StatCard
        icon="payments"
        tone="info"
        label="Spent, all companies"
        value={formatAmount(data.totals.spent)}
        hint={`in ${data.range.label}`}
      />
      <StatCard
        icon="groups"
        label="Of which pay"
        value={formatAmount(data.totals.people)}
        hint="salaries, trial pay and one-offs"
      />
      <StatCard
        icon="schedule"
        tone="warning"
        label="Still to pay"
        value={formatAmount(data.totals.committed)}
        hint={`by ${longDay(data.range.to)}`}
      />
    </div>
    <Panel>
      <PanelHeader
        title={`Every company you own, ${data.range.label}`}
        description="Each company keeps its own budget. Click one to open it."
      />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-neutral-500">
              <th className="px-5 py-2 font-medium">Company</th>
              <th className="px-5 py-2 text-right font-medium">Spent</th>
              <th className="px-5 py-2 text-right font-medium">Of which pay</th>
              <th className="px-5 py-2 text-right font-medium">Still to pay</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05] auto-light:divide-black/[0.06]">
            {data.companies.map((c) => (
              <tr
                key={c.companyId}
                onClick={() => onOpen(c.companyId)}
                className="cursor-pointer text-neutral-300 hover:bg-white/[0.03] auto-light:text-neutral-700 auto-light:hover:bg-black/[0.03]"
              >
                <td className="px-5 py-2.5 font-medium text-neutral-100 auto-light:text-neutral-900">
                  {c.name}
                </td>
                <td className="px-5 py-2.5 text-right tabular-nums">
                  {formatAmount(c.spent)}
                </td>
                <td className="px-5 py-2.5 text-right tabular-nums">
                  {formatAmount(c.people)}
                </td>
                <td className="px-5 py-2.5 text-right tabular-nums">
                  {formatAmount(c.committed)}
                </td>
              </tr>
            ))}
            <tr className="font-semibold text-neutral-100 auto-light:text-neutral-900">
              <td className="px-5 py-2.5">Together</td>
              <td className="px-5 py-2.5 text-right tabular-nums">
                {formatAmount(data.totals.spent)}
              </td>
              <td className="px-5 py-2.5 text-right tabular-nums">
                {formatAmount(data.totals.people)}
              </td>
              <td className="px-5 py-2.5 text-right tabular-nums">
                {formatAmount(data.totals.committed)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </Panel>
  </div>
);
