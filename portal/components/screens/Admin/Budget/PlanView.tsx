'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { addMonths, longMonthName, monthName } from '@/lib/budget/periods';
import {
  type CategoryView,
  hireMonths,
  type PlannedHire,
  type PlanPage,
  sumOf,
} from '@/lib/budget/types';
import { longDay, shortDay } from '@/lib/payments/schedule';
import { CYCLE_PER, formatAmount } from '@/lib/payments/types';
import { cn } from '@/lib/utils';
import { PortalSdk } from '@/utils/services/PortalSdk';

import {
  AdminButton,
  AdminModal,
  EmptyState,
  Icon,
  Panel,
  PanelHeader,
  Pill,
  SkeletonRows,
  UserAvatar,
} from '../shared/AdminUI';
import { errorText } from '../Workspace/shared';
import { HireDialog, LineDialog, StartDialog } from './PlanDialogs';

/*
 * Budget > Plan: the year's plan per top-level category, quarter by
 * quarter, against what is spent and still to pay; the people forecast and
 * planned hires under it; approval, revisions and the plan's history.
 */

const QUARTERS = [0, 1, 2, 3];
const quarterOf = (months: number[], q: number) =>
  months[q * 3] + months[q * 3 + 1] + months[q * 3 + 2];

export async function postPlan(
  page: PlanPage,
  body: Record<string, unknown>,
): Promise<PlanPage> {
  const res = await PortalSdk.postData('/api/budget/plan', {
    companyId: page.companyId,
    fy: page.fy.start,
    ...body,
  });
  return res?.data;
}

/** What a category spent and still has to pay this year, month by month. */
export const actualOf = (page: PlanPage, id: string) => {
  const a = page.actual.find((x) => x.categoryId === id);
  return {
    spent: a?.spent ?? Array.from({ length: 12 }, () => 0),
    committed: a?.committed ?? Array.from({ length: 12 }, () => 0),
  };
};

export const PlanTab = ({
  companyId,
  fy,
  onChanged,
}: {
  companyId: string;
  fy: string;
  /** The plan changed: the Overview's numbers need it too. */
  onChanged: () => void;
}) => {
  const [page, setPage] = useState<PlanPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [hire, setHire] = useState<PlannedHire | 'new' | null>(null);
  const [approving, setApproving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await PortalSdk.getData(
        `/api/budget/plan?companyId=${companyId}&fy=${fy}`,
        null,
      );
      setPage(res?.data ?? null);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [companyId, fy]);

  useEffect(() => {
    load();
  }, [load]);

  if (!page)
    return (
      <Panel>
        <SkeletonRows rows={5} />
      </Panel>
    );

  const changed = (next: PlanPage) => {
    setPage(next);
    onChanged();
  };

  const plan = page.plan;
  const lines = plan?.lines ?? [];
  const approved = plan?.status === 'APPROVED';
  const tops = page.categories.filter(
    (c) =>
      !c.parentId && (!c.archived || lines.some((l) => l.categoryId === c.id)),
  );
  const lastSpent = sumOf(page.lastYear.spent.flatMap((l) => l.months));
  const lastPlan = page.lastYear.plan
    ? sumOf(page.lastYear.plan.flatMap((l) => l.months))
    : 0;
  const canStart = !approved && (lastSpent > 0 || lastPlan > 0);

  const approve = async () => {
    setBusy(true);
    try {
      changed(await postPlan(page, { action: 'approve' }));
      toast.success('The plan is approved.');
      setApproving(false);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const total = lines.reduce((s, l) => s + sumOf(l.months), 0);

  return (
    <div
      className={cn(
        'flex flex-col gap-5 transition-opacity',
        loading && 'opacity-60',
      )}
    >
      <Panel>
        <PanelHeader
          icon="event_note"
          title={`Plan for ${page.fy.label}`}
          description={<PlanStatus page={page} />}
          actions={
            <>
              {plan && plan.log.length > 0 && (
                <AdminButton
                  size="sm"
                  tone="ghost"
                  icon="history"
                  onClick={() => setHistory(true)}
                >
                  History
                </AdminButton>
              )}
              {canStart && (
                <AdminButton
                  size="sm"
                  icon="content_copy"
                  onClick={() => setStarting(true)}
                >
                  Start from last year
                </AdminButton>
              )}
              {!approved && lines.length > 0 && (
                <AdminButton
                  size="sm"
                  tone="primary"
                  icon="verified"
                  onClick={() => setApproving(true)}
                >
                  Approve
                </AdminButton>
              )}
            </>
          }
        />
        <PlanTable
          page={page}
          tops={tops}
          onOpen={setLine}
          emptyHint={
            !lines.length
              ? canStart
                ? `Start from ${page.lastYear.label}, or click a category to plan it.`
                : 'Click a category to plan it. Quarters and the year add up from the months.'
              : null
          }
        />
      </Panel>

      <PeopleForecast
        page={page}
        onAddHire={() => setHire('new')}
        onOpenHire={setHire}
        onOpenPeople={() => {
          const people = page.categories.find((c) => c.system === 'people');
          if (people) setLine(people.id);
        }}
      />

      {line && (
        <LineDialog
          page={page}
          categoryId={line}
          onClose={() => setLine(null)}
          onDone={(next) => {
            changed(next);
            setLine(null);
          }}
          onChanged={changed}
        />
      )}
      {starting && (
        <StartDialog
          page={page}
          onClose={() => setStarting(false)}
          onDone={(next) => {
            changed(next);
            setStarting(false);
          }}
        />
      )}
      {hire && (
        <HireDialog
          page={page}
          hire={hire === 'new' ? null : hire}
          onClose={() => setHire(null)}
          onDone={(next) => {
            changed(next);
            setHire(null);
          }}
        />
      )}
      {approving && (
        <AdminModal
          open
          onOpenChange={(open) => !open && setApproving(false)}
          size="sm"
          icon="verified"
          title={`Approve the plan for ${page.fy.label}?`}
          description={`${formatAmount(total)} over ${lines.length} ${lines.length === 1 ? 'category' : 'categories'}.`}
          footer={
            <>
              <AdminButton
                tone="ghost"
                size="sm"
                onClick={() => setApproving(false)}
              >
                Cancel
              </AdminButton>
              <AdminButton
                tone="primary"
                size="sm"
                icon="verified"
                loading={busy}
                onClick={approve}
              >
                Approve
              </AdminButton>
            </>
          }
        >
          <p className="text-sm text-neutral-400 auto-light:text-neutral-600">
            A copy of the plan as it is now is kept as the original. You can
            still change it after; each change is a revision, logged with who
            made it and why, and the original stays to compare against.
          </p>
        </AdminModal>
      )}
      {history && plan && (
        <AdminModal
          open
          onOpenChange={(open) => !open && setHistory(false)}
          size="md"
          icon="history"
          title={`History of the ${page.fy.label} plan`}
        >
          <ol className="flex flex-col gap-3">
            {plan.log.map((e, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-neutral-500" />
                <div className="min-w-0">
                  <p className="text-neutral-200 auto-light:text-neutral-800">
                    {e.text}
                  </p>
                  <p className="text-xs text-neutral-500">
                    {[e.byName, longDay(e.at.slice(0, 10))]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </AdminModal>
      )}
    </div>
  );
};

const PlanStatus = ({ page }: { page: PlanPage }) => {
  const plan = page.plan;
  if (!plan?.lines.length)
    return (
      <>
        No plan yet. Plan what each category may spend this year, then approve
        it.
      </>
    );
  if (plan.status === 'DRAFT')
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <Pill tone="warning">Draft</Pill>
        Approve it once it’s right. Changes after that are kept as revisions.
      </span>
    );
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Pill tone="positive" icon="verified">
        Approved
      </Pill>
      {plan.approved &&
        `${shortDay(plan.approved.at.slice(0, 10), true)}${plan.approved.byName ? ` by ${plan.approved.byName}` : ''}.`}
      {plan.revisions > 0 &&
        ` Revised ${plan.revisions === 1 ? 'once' : plan.revisions === 2 ? 'twice' : `${plan.revisions} times`} since; the original is kept.`}
    </span>
  );
};

/* ---------------------------------- table --------------------------------- */

const PlanTable = ({
  page,
  tops,
  onOpen,
  emptyHint,
}: {
  page: PlanPage;
  tops: CategoryView[];
  onOpen: (id: string) => void;
  emptyHint: string | null;
}) => {
  const plan = page.plan;
  const original = plan?.original ?? null;
  const thisQuarter =
    page.today >= page.fy.start && page.today < addMonths(page.fy.start, 12)
      ? Math.floor(
          ((Number(page.today.slice(5, 7)) - 4 + 12) % 12) /* 0 = April */ / 3,
        )
      : -1;
  const rows = tops.map((c) => {
    const months =
      plan?.lines.find((l) => l.categoryId === c.id)?.months ?? null;
    const a = actualOf(page, c.id);
    const actual = sumOf(a.spent) + sumOf(a.committed);
    const was = original
      ? sumOf(original.lines.find((l) => l.categoryId === c.id)?.months ?? [])
      : null;
    return { cat: c, months, actual, was };
  });
  const sumQ = (q: number) =>
    rows.reduce((s, r) => s + (r.months ? quarterOf(r.months, q) : 0), 0);
  const planned = rows.reduce(
    (s, r) => s + (r.months ? sumOf(r.months) : 0),
    0,
  );
  const actual = rows.reduce((s, r) => s + r.actual, 0);
  const was = original
    ? original.lines.reduce((s, l) => s + sumOf(l.months), 0)
    : null;
  const head = 'px-3 py-2 text-right font-medium';
  const cell = 'px-3 py-2.5 text-right tabular-nums';
  return (
    <>
      {emptyHint && (
        <p className="flex items-center gap-1.5 border-b border-white/[0.05] px-5 py-2.5 text-xs text-neutral-400 auto-light:border-black/[0.06] auto-light:text-neutral-600">
          <Icon name="lightbulb" className="text-[16px]" />
          {emptyHint}
        </p>
      )}
      <div className="custom-scrollbar overflow-x-auto pb-1">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="text-left text-xs text-neutral-500">
              <th className="px-5 py-2 font-medium">Category</th>
              {QUARTERS.map((q) => (
                <th
                  key={q}
                  className={cn(
                    head,
                    q === thisQuarter &&
                      'text-neutral-200 auto-light:text-neutral-800',
                  )}
                >
                  Q{q + 1}
                  <span className="block text-[10px] font-normal text-neutral-500">
                    {monthName(addMonths(page.fy.start, q * 3))}–
                    {monthName(addMonths(page.fy.start, q * 3 + 2))}
                  </span>
                </th>
              ))}
              {was !== null && <th className={head}>Original</th>}
              <th className={head}>{was !== null ? 'Now' : 'Year'}</th>
              <th className={head}>
                Actual
                <span className="block text-[10px] font-normal text-neutral-500">
                  spent and to pay
                </span>
              </th>
              <th className={cn(head, 'pr-5')}>Left</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05] auto-light:divide-black/[0.06]">
            {rows.map((r) => {
              const year = r.months ? sumOf(r.months) : 0;
              const left = year - r.actual;
              return (
                <tr
                  key={r.cat.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpen(r.cat.id)}
                  onKeyDown={(e) => e.key === 'Enter' && onOpen(r.cat.id)}
                  className="cursor-pointer text-neutral-300 hover:bg-white/[0.03] auto-light:text-neutral-700 auto-light:hover:bg-black/[0.03]"
                >
                  <td className="px-5 py-2.5">
                    <span className="flex items-center gap-1.5 text-neutral-100 auto-light:text-neutral-900">
                      {r.cat.name}
                      {r.cat.system === 'people' && (
                        <Icon
                          name="groups"
                          className="text-[15px] text-neutral-500"
                        />
                      )}
                    </span>
                  </td>
                  {QUARTERS.map((q) => (
                    <td key={q} className={cell}>
                      {r.months && quarterOf(r.months, q)
                        ? formatAmount(quarterOf(r.months, q))
                        : '–'}
                    </td>
                  ))}
                  {was !== null && (
                    <td className={cn(cell, 'text-neutral-500')}>
                      {r.was ? formatAmount(r.was) : '–'}
                    </td>
                  )}
                  <td
                    className={cn(
                      cell,
                      'font-medium text-neutral-100 auto-light:text-neutral-900',
                    )}
                  >
                    {year ? (
                      formatAmount(year)
                    ) : (
                      <span className="font-normal text-neutral-500">
                        Not planned
                      </span>
                    )}
                    {r.was !== null && r.was !== year && (
                      <span className="block text-[10px] font-normal text-neutral-500">
                        {year > r.was ? '+' : '−'}
                        {formatAmount(Math.abs(year - r.was))} revised
                      </span>
                    )}
                  </td>
                  <td className={cell}>
                    {r.actual ? formatAmount(r.actual) : '–'}
                  </td>
                  <td
                    className={cn(
                      cell,
                      'pr-5',
                      year &&
                        left < 0 &&
                        'text-amber-300 auto-light:text-amber-700',
                    )}
                  >
                    {!year
                      ? '–'
                      : left < 0
                        ? `${formatAmount(-left)} over`
                        : formatAmount(left)}
                  </td>
                </tr>
              );
            })}
            <tr className="font-semibold text-neutral-100 auto-light:text-neutral-900">
              <td className="px-5 py-2.5">Total</td>
              {QUARTERS.map((q) => (
                <td key={q} className={cell}>
                  {formatAmount(sumQ(q))}
                </td>
              ))}
              {was !== null && (
                <td className={cn(cell, 'text-neutral-400')}>
                  {formatAmount(was)}
                </td>
              )}
              <td className={cell}>{formatAmount(planned)}</td>
              <td className={cell}>{formatAmount(actual)}</td>
              <td
                className={cn(
                  cell,
                  'pr-5',
                  planned - actual < 0 &&
                    'text-amber-300 auto-light:text-amber-700',
                )}
              >
                {planned - actual < 0
                  ? `${formatAmount(actual - planned)} over`
                  : formatAmount(planned - actual)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
};

/* ----------------------------- people forecast ---------------------------- */

const PeopleForecast = ({
  page,
  onAddHire,
  onOpenHire,
  onOpenPeople,
}: {
  page: PlanPage;
  onAddHire: () => void;
  onOpenHire: (h: PlannedHire) => void;
  onOpenPeople: () => void;
}) => {
  const { people, total } = page.forecast;
  const hires = page.plan?.hires ?? [];
  const peopleId = page.categories.find((c) => c.system === 'people')?.id;
  const peoplePlan = sumOf(
    page.plan?.lines.find((l) => l.categoryId === peopleId)?.months ?? [],
  );
  const gap = total - peoplePlan;
  const fyEnd = addMonths(page.fy.start, 12);
  return (
    <Panel>
      <PanelHeader
        icon="groups"
        title="People forecast"
        description={`${formatAmount(total)} for the year: pay so far, then each Paid person’s pay ahead with raises and last days, and planned hires.`}
        actions={
          <AdminButton size="sm" icon="person_add" onClick={onAddHire}>
            Plan a hire
          </AdminButton>
        }
      />
      {total > 0 && Math.abs(gap) >= 1 && (
        <div className="flex flex-wrap items-center gap-3 border-b border-white/[0.05] px-5 py-2.5 text-xs text-neutral-400 auto-light:border-black/[0.06] auto-light:text-neutral-600">
          <Icon name="info" className="text-[16px]" />
          <span className="flex-1">
            {peoplePlan
              ? `The People plan is ${formatAmount(peoplePlan)}, ${formatAmount(Math.abs(gap))} ${gap > 0 ? 'less' : 'more'} than this forecast.`
              : 'People isn’t planned yet.'}
          </span>
          <AdminButton size="sm" tone="ghost" onClick={onOpenPeople}>
            {peoplePlan ? 'Update the People plan' : 'Plan People'}
          </AdminButton>
        </div>
      )}
      {people.length || hires.length ? (
        <div className="divide-y divide-white/[0.05] auto-light:divide-black/[0.06]">
          {people.map((p) => {
            const leaves = p.endDate && p.endDate < fyEnd ? p.endDate : null;
            return (
              <div
                key={p.userId}
                className="flex items-center gap-3 px-5 py-2.5"
              >
                <UserAvatar src={p.avatar} name={p.name} size={30} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-neutral-100 auto-light:text-neutral-900">
                    {p.name}
                  </p>
                  <p className="truncate text-xs text-neutral-500">
                    {[
                      p.rateNow
                        ? `${formatAmount(p.rateNow)} ${CYCLE_PER[p.cycle]}`
                        : 'Not paid now',
                      ...p.changes.map(
                        (c) =>
                          `${formatAmount(c.amount)} from ${shortDay(c.from)}`,
                      ),
                      leaves && `last day ${shortDay(leaves, true)}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                {p.changes.length > 0 && (
                  <Pill tone="info" icon="trending_up">
                    Raise
                  </Pill>
                )}
                {leaves && <Pill icon="logout">Leaving</Pill>}
                <span className="w-28 text-right text-sm font-medium tabular-nums text-neutral-100 auto-light:text-neutral-900">
                  {formatAmount(p.total)}
                </span>
              </div>
            );
          })}
          {hires.map((h) => {
            // Struck through once filled: their real pay above counts instead.
            const year = sumOf(
              hireMonths(page.fy.start, { ...h, filled: null }),
            );
            return (
              <div
                key={h.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenHire(h)}
                onKeyDown={(e) => e.key === 'Enter' && onOpenHire(h)}
                className="flex cursor-pointer items-center gap-3 px-5 py-2.5 hover:bg-white/[0.03] auto-light:hover:bg-black/[0.03]"
              >
                <span className="flex size-[30px] shrink-0 items-center justify-center rounded-full border border-dashed border-white/20 text-[16px] text-neutral-400 auto-light:border-black/20">
                  <Icon name="person_add" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-neutral-100 auto-light:text-neutral-900">
                    {h.title}
                  </p>
                  <p className="truncate text-xs text-neutral-500">
                    {h.filled
                      ? `Hired${h.filled.name ? `: ${h.filled.name}` : ''}. Their real pay counts now.`
                      : `${formatAmount(h.monthlyPay)} a month, starting ${longMonthName(h.startMonth)}`}
                  </p>
                </div>
                {h.filled ? (
                  <Pill tone="positive" icon="check">
                    Hired
                  </Pill>
                ) : (
                  <Pill icon="schedule">Planned hire</Pill>
                )}
                <span
                  className={cn(
                    'w-28 text-right text-sm font-medium tabular-nums',
                    h.filled
                      ? 'text-neutral-500 line-through'
                      : 'text-neutral-100 auto-light:text-neutral-900',
                  )}
                >
                  {formatAmount(year)}
                </span>
              </div>
            );
          })}
          <div className="flex items-center justify-between px-5 py-2.5 text-sm font-semibold text-neutral-100 auto-light:text-neutral-900">
            <span>Forecast for {page.fy.label}</span>
            <span className="tabular-nums">{formatAmount(total)}</span>
          </div>
        </div>
      ) : (
        <EmptyState
          icon="groups"
          title="No pay to forecast"
          description="Set people as Paid in Payments, or plan a hire, and their pay through the year shows here."
          action={
            <AdminButton size="sm" icon="person_add" onClick={onAddHire}>
              Plan a hire
            </AdminButton>
          }
        />
      )}
    </Panel>
  );
};
