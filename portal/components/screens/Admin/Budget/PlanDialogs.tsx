'use client';

import { useState } from 'react';
import { toast } from 'sonner';

import {
  addMonths,
  fyMonths,
  longMonthName,
  monthName,
} from '@/lib/budget/periods';
import {
  emptyMonths,
  hireMonths,
  type PlanLine,
  type PlannedHire,
  type PlanPage,
  spreadYear,
  sumOf,
} from '@/lib/budget/types';
import { formatAmount } from '@/lib/payments/types';
import { cn } from '@/lib/utils';

import {
  AdminButton,
  AdminModal,
  CheckBox,
  ConfirmDialog,
  Field,
  Icon,
  NativeSelect,
  Segmented,
  TextInput,
} from '../shared/AdminUI';
import { errorText } from '../Workspace/shared';
import { actualOf, postPlan } from './PlanView';

const sameMonths = (a: number[], b: number[]) => a.every((n, i) => n === b[i]);
const isEven = (m: number[]) => sameMonths(m, spreadYear(sumOf(m)));
const toInputs = (m: number[]) => m.map((n) => (n ? String(n) : ''));
const rupees = (v: string) => Math.max(0, Math.round(Number(v) || 0));
const lineOf = (lines: PlanLine[] | null | undefined, id: string) =>
  lines?.find((l) => l.categoryId === id)?.months ?? null;

/** A small fact above a form: "Last year · ₹2,40,000". */
const Fact = ({ label, value }: { label: string; value: string }) => (
  <div className="min-w-0 rounded-lg border border-white/[0.07] px-3 py-2 auto-light:border-black/[0.08]">
    <p className="truncate text-[11px] text-neutral-500">{label}</p>
    <p className="truncate text-sm font-medium tabular-nums text-neutral-100 auto-light:text-neutral-900">
      {value}
    </p>
  </div>
);

/* ------------------------------ one category ------------------------------ */

/** Plan one category: the same each month, or month by month. */
export const LineDialog = ({
  page,
  categoryId,
  onClose,
  onDone,
  onChanged,
}: {
  page: PlanPage;
  categoryId: string;
  onClose: () => void;
  onDone: (next: PlanPage) => void;
  /** A change that keeps the dialog open, like the over-plan rule. */
  onChanged: (next: PlanPage) => void;
}) => {
  const cat = page.categories.find((c) => c.id === categoryId);
  const existing = lineOf(page.plan?.lines, categoryId);
  const approved = page.plan?.status === 'APPROVED';
  const [mode, setMode] = useState<'year' | 'months'>(
    existing && !isEven(existing) ? 'months' : 'year',
  );
  const [year, setYear] = useState(existing ? String(sumOf(existing)) : '');
  const [months, setMonths] = useState(toInputs(existing ?? emptyMonths()));
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [rule, setRule] = useState(cat?.overPlan ?? 'warn');

  const changeRule = async (next: 'warn' | 'ask') => {
    const was = rule;
    setRule(next);
    try {
      onChanged(
        await postPlan(page, { action: 'rule', categoryId, rule: next }),
      );
      toast.success(
        next === 'ask'
          ? 'Saved. Going over now needs an owner.'
          : 'Saved. Going over only warns.',
      );
    } catch (err) {
      setRule(was);
      toast.error(errorText(err));
    }
  };

  const values =
    mode === 'year' ? spreadYear(rupees(year)) : months.map(rupees);
  const total = sumOf(values);
  const lastSpent = lineOf(page.lastYear.spent, categoryId);
  const lastPlan = lineOf(page.lastYear.plan, categoryId);
  const people = cat?.system === 'people';
  const actual = actualOf(page, categoryId);
  const unchanged = existing ? sameMonths(existing, values) : total === 0;

  const fill = (m: number[]) => {
    setMode(isEven(m) ? 'year' : 'months');
    setYear(String(sumOf(m)));
    setMonths(toInputs(m));
  };
  const switchMode = (next: 'year' | 'months') => {
    if (next === 'months' && mode === 'year') setMonths(toInputs(values));
    if (next === 'year' && mode === 'months')
      setYear(total ? String(total) : '');
    setMode(next);
  };

  const save = async (list: number[]) => {
    setSaving(true);
    try {
      const next = await postPlan(page, {
        action: 'line',
        categoryId,
        months: list,
        reason,
      });
      toast.success(sumOf(list) ? 'Saved.' : 'Taken out of the plan.');
      onDone(next);
    } catch (err) {
      toast.error(errorText(err));
      setSaving(false);
    }
  };

  if (!cat) return null;
  const quick: Array<{ label: string; months: number[] }> = [
    ...(people && page.forecast.total
      ? [{ label: 'Use the people forecast', months: page.forecast.months }]
      : []),
    ...(lastSpent && sumOf(lastSpent)
      ? [{ label: `Use ${page.lastYear.label}’s spending`, months: lastSpent }]
      : []),
    ...(lastPlan && sumOf(lastPlan)
      ? [{ label: `Use ${page.lastYear.label}’s plan`, months: lastPlan }]
      : []),
  ];

  return (
    <AdminModal
      open
      onOpenChange={(open) => !open && onClose()}
      size="lg"
      icon={people ? 'groups' : 'event_note'}
      title={`${cat.name}, ${page.fy.label}`}
      description="Sub-categories count towards it. Quarters and the year add up from the months."
      footer={
        <>
          {existing && (
            <AdminButton
              tone="ghost"
              size="sm"
              icon="remove_circle"
              className="mr-auto"
              disabled={saving}
              onClick={() => save(emptyMonths())}
            >
              Take out of the plan
            </AdminButton>
          )}
          <AdminButton tone="ghost" size="sm" onClick={onClose}>
            Cancel
          </AdminButton>
          <AdminButton
            tone="primary"
            size="sm"
            icon="check"
            disabled={unchanged}
            loading={saving}
            onClick={() => save(values)}
          >
            {approved ? 'Save the revision' : 'Save'}
          </AdminButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-2 sm:grid-cols-3">
          <Fact
            label={`${page.lastYear.label}, spent${page.lastYear.estimatedFrom ? ' (rest estimated)' : ''}`}
            value={lastSpent ? formatAmount(sumOf(lastSpent)) : '–'}
          />
          <Fact
            label="This year, spent and to pay"
            value={formatAmount(sumOf(actual.spent) + sumOf(actual.committed))}
          />
          {people ? (
            <Fact
              label="People forecast"
              value={formatAmount(page.forecast.total)}
            />
          ) : (
            <Fact
              label={`${page.lastYear.label}, planned`}
              value={lastPlan ? formatAmount(sumOf(lastPlan)) : '–'}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented<'year' | 'months'>
            value={mode}
            onChange={switchMode}
            options={[
              { value: 'year', label: 'Same each month' },
              { value: 'months', label: 'Month by month' },
            ]}
          />
          <div className="flex flex-wrap gap-1">
            {quick.map((q) => (
              <AdminButton
                key={q.label}
                size="sm"
                tone="ghost"
                icon="input"
                onClick={() => fill(q.months)}
              >
                {q.label}
              </AdminButton>
            ))}
          </div>
        </div>

        {mode === 'year' ? (
          <Field
            label="For the year (₹)"
            hint={
              total
                ? `${formatAmount(Math.floor(total / 12))} a month`
                : 'Spread evenly over the 12 months.'
            }
          >
            <TextInput
              type="number"
              inputMode="numeric"
              min={0}
              value={year}
              onChange={(e) => setYear(e.target.value)}
              placeholder="0"
              autoFocus
            />
          </Field>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((q) => (
              <div
                key={q}
                className="rounded-xl border border-white/[0.07] p-3 auto-light:border-black/[0.08]"
              >
                <p className="mb-2 flex items-baseline justify-between text-xs">
                  <span className="font-medium text-neutral-300 auto-light:text-neutral-700">
                    Q{q + 1}
                  </span>
                  <span className="tabular-nums text-neutral-500">
                    {formatAmount(
                      values[q * 3] + values[q * 3 + 1] + values[q * 3 + 2],
                    )}
                  </span>
                </p>
                <div className="flex flex-col gap-1.5">
                  {[0, 1, 2].map((k) => {
                    const i = q * 3 + k;
                    return (
                      <label key={i} className="flex items-center gap-2">
                        <span className="w-8 text-xs text-neutral-500">
                          {monthName(addMonths(page.fy.start, i))}
                        </span>
                        <TextInput
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={months[i]}
                          onChange={(e) =>
                            setMonths((m) =>
                              m.map((v, j) => (j === i ? e.target.value : v)),
                            )
                          }
                          placeholder="0"
                          className="h-8 text-sm"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="flex items-center justify-between rounded-lg bg-white/[0.04] px-3 py-2 text-sm auto-light:bg-black/[0.04]">
          <span className="text-neutral-400 auto-light:text-neutral-600">
            {existing
              ? `For the year, was ${formatAmount(sumOf(existing))}`
              : 'For the year'}
          </span>
          <span className="font-semibold tabular-nums text-neutral-100 auto-light:text-neutral-900">
            {formatAmount(total)}
          </span>
        </p>

        {approved && (
          <Field
            label="Why the change?"
            hint="Optional. The plan is approved, so this is kept as a revision with your name; the original stays to compare."
          >
            <TextInput
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. New design tool for the team"
            />
          </Field>
        )}

        {(cat.system === 'claims' || cat.system === 'people') && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-4 auto-light:border-black/[0.07]">
            <div className="min-w-0">
              <p className="text-sm text-neutral-200 auto-light:text-neutral-800">
                When an approval would go over the plan
              </p>
              <p className="text-xs text-neutral-500">
                {cat.system === 'claims'
                  ? 'Approving claims, by anyone who manages payments.'
                  : 'Adding one-off payments, by anyone who manages payments.'}{' '}
                Owners can always go over.
              </p>
            </div>
            <Segmented<'warn' | 'ask'>
              value={rule}
              onChange={changeRule}
              options={[
                { value: 'warn', label: 'Just warn' },
                { value: 'ask', label: 'Ask an owner' },
              ]}
            />
          </div>
        )}
      </div>
    </AdminModal>
  );
};

/* ----------------------------- from last year ----------------------------- */

/** Start the plan from last year's spending or plan, with ± % per category. */
export const StartDialog = ({
  page,
  onClose,
  onDone,
}: {
  page: PlanPage;
  onClose: () => void;
  onDone: (next: PlanPage) => void;
}) => {
  const hasSpent = page.lastYear.spent.some((l) => sumOf(l.months) > 0);
  const hasPlan = !!page.lastYear.plan?.length;
  const [source, setSource] = useState<'spent' | 'plan'>(
    hasSpent ? 'spent' : 'plan',
  );
  const [all, setAll] = useState('0');
  const [pct, setPct] = useState<Record<string, string>>({});
  const [forecast, setForecast] = useState(page.forecast.total > 0);
  const [saving, setSaving] = useState(false);
  const base =
    source === 'plan' ? (page.lastYear.plan ?? []) : page.lastYear.spent;
  const peopleId = page.categories.find((c) => c.system === 'people')?.id;

  const rows = page.categories
    .filter((c) => !c.parentId && !c.archived)
    .map((c) => {
      const from = lineOf(base, c.id);
      const usesForecast = c.id === peopleId && forecast;
      const raw = pct[c.id] ?? '';
      const p = Number(raw === '' ? all : raw) || 0;
      const k = 1 + Math.min(1000, Math.max(-100, p)) / 100;
      const next = usesForecast
        ? page.forecast.months
        : (from ?? emptyMonths()).map((n) => Math.max(0, Math.round(n * k)));
      return {
        cat: c,
        last: from ? sumOf(from) : 0,
        next: sumOf(next),
        usesForecast,
      };
    })
    .filter((r) => r.last > 0 || r.usesForecast);
  const total = rows.reduce((s, r) => s + r.next, 0);
  const replacing = !!page.plan?.lines.length;

  const start = async () => {
    setSaving(true);
    try {
      const changes: Record<string, number> = {};
      for (const [id, v] of Object.entries(pct))
        if (v !== '') changes[id] = Number(v) || 0;
      const next = await postPlan(page, {
        action: 'start',
        source,
        all: Number(all) || 0,
        changes,
        peopleMonths: forecast ? page.forecast.months : undefined,
      });
      toast.success('The plan is started. Check each category, then approve.');
      onDone(next);
    } catch (err) {
      toast.error(errorText(err));
      setSaving(false);
    }
  };

  return (
    <AdminModal
      open
      onOpenChange={(open) => !open && onClose()}
      size="lg"
      icon="content_copy"
      title={`Start ${page.fy.label} from ${page.lastYear.label}`}
      description="Each month keeps last year’s shape, so yearly bills land in the same month."
      footer={
        <>
          <AdminButton tone="ghost" size="sm" onClick={onClose}>
            Cancel
          </AdminButton>
          <AdminButton
            tone="primary"
            size="sm"
            icon="check"
            disabled={!total}
            loading={saving}
            onClick={start}
          >
            Make the draft
          </AdminButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {hasSpent && hasPlan && (
          <Segmented<'spent' | 'plan'>
            value={source}
            onChange={setSource}
            options={[
              { value: 'spent', label: 'What was spent' },
              { value: 'plan', label: 'What was planned' },
            ]}
          />
        )}
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Change everything by (%)" className="w-48">
            <TextInput
              type="number"
              inputMode="decimal"
              value={all}
              onChange={(e) => setAll(e.target.value)}
            />
          </Field>
          {page.forecast.total > 0 && (
            <button
              type="button"
              role="checkbox"
              aria-checked={forecast}
              onClick={() => setForecast((f) => !f)}
              className="flex h-10 items-center gap-2 text-sm text-neutral-300 auto-light:text-neutral-700"
            >
              <CheckBox checked={forecast} size="sm" />
              Plan People from the forecast ({formatAmount(page.forecast.total)}
              )
            </button>
          )}
        </div>
        <div className="overflow-x-auto rounded-xl border border-white/[0.07] auto-light:border-black/[0.08]">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-neutral-500">
                <th className="px-3 py-2 font-medium">Category</th>
                <th className="px-3 py-2 text-right font-medium">
                  {page.lastYear.label}
                </th>
                <th className="w-28 px-3 py-2 text-right font-medium">
                  Change (%)
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  {page.fy.label}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] auto-light:divide-black/[0.06]">
              {rows.map((r) => (
                <tr
                  key={r.cat.id}
                  className="text-neutral-300 auto-light:text-neutral-700"
                >
                  <td className="px-3 py-1.5">{r.cat.name}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {r.last ? formatAmount(r.last) : '–'}
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    {r.usesForecast ? (
                      <span className="text-xs text-neutral-500">forecast</span>
                    ) : (
                      <TextInput
                        type="number"
                        inputMode="decimal"
                        value={pct[r.cat.id] ?? ''}
                        placeholder={all || '0'}
                        onChange={(e) =>
                          setPct((p) => ({ ...p, [r.cat.id]: e.target.value }))
                        }
                        className="h-8 text-right text-sm"
                      />
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-right font-medium tabular-nums text-neutral-100 auto-light:text-neutral-900">
                    {formatAmount(r.next)}
                  </td>
                </tr>
              ))}
              <tr className="font-semibold text-neutral-100 auto-light:text-neutral-900">
                <td className="px-3 py-2" colSpan={3}>
                  Together
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatAmount(total)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        {source === 'spent' && page.lastYear.estimatedFrom && (
          <p className="flex items-start gap-1.5 text-xs text-neutral-500">
            <Icon name="info" className="mt-px text-[16px]" />
            {page.lastYear.label} isn’t over yet: from{' '}
            {longMonthName(page.lastYear.estimatedFrom)} on, each category
            counts at its monthly average so far.
          </p>
        )}
        {replacing && (
          <p className="flex items-center gap-1.5 text-xs text-amber-300 auto-light:text-amber-700">
            <Icon name="warning" className="text-[16px]" />
            This replaces the numbers already in the draft.
          </p>
        )}
      </div>
    </AdminModal>
  );
};

/* ------------------------------- planned hire ----------------------------- */

export const HireDialog = ({
  page,
  hire,
  onClose,
  onDone,
}: {
  page: PlanPage;
  hire: PlannedHire | null;
  onClose: () => void;
  onDone: (next: PlanPage) => void;
}) => {
  const months = fyMonths(page.fy.start);
  const thisMonth = `${page.today.slice(0, 7)}-01`;
  const firstOpen =
    months.find((m) => m > thisMonth) ?? months[0] ?? page.fy.start;
  const [openingId, setOpeningId] = useState(hire?.openingId ?? '');
  const [title, setTitle] = useState(hire?.title ?? '');
  const [pay, setPay] = useState(hire ? String(hire.monthlyPay) : '');
  const [startMonth, setStartMonth] = useState(hire?.startMonth ?? firstOpen);
  const [filledBy, setFilledBy] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const options = months.includes(startMonth)
    ? months
    : [startMonth, ...months];
  const adds = sumOf(
    hireMonths(page.fy.start, {
      id: '',
      title,
      monthlyPay: rupees(pay),
      startMonth,
      openingId: null,
      filled: null,
    }),
  );
  const ready = (!!title.trim() || !!openingId) && rupees(pay) > 0;

  const send = async (body: Record<string, unknown>, done: string) => {
    setSaving(true);
    try {
      const next = await postPlan(page, body);
      toast.success(done);
      onDone(next);
    } catch (err) {
      toast.error(errorText(err));
      setSaving(false);
    }
  };

  return (
    <>
      <AdminModal
        open
        onOpenChange={(open) => !open && onClose()}
        size="sm"
        icon="person_add"
        title={hire ? hire.title : 'Plan a hire'}
        description="Counted in the people forecast from the month after they start, when their first pay is due."
        footer={
          <>
            {hire && (
              <AdminButton
                tone="ghost"
                size="sm"
                icon="delete"
                className="mr-auto"
                onClick={() => setConfirmDelete(true)}
              >
                Remove
              </AdminButton>
            )}
            <AdminButton tone="ghost" size="sm" onClick={onClose}>
              Cancel
            </AdminButton>
            <AdminButton
              tone="primary"
              size="sm"
              icon="check"
              disabled={!ready}
              loading={saving}
              onClick={() =>
                send(
                  {
                    action: 'hire',
                    hire: {
                      id: hire?.id,
                      title,
                      monthlyPay: rupees(pay),
                      startMonth,
                      openingId: openingId || null,
                    },
                  },
                  hire ? 'Saved.' : 'Added to the forecast.',
                )
              }
            >
              {hire ? 'Save' : 'Add'}
            </AdminButton>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {page.openings.length > 0 && (
            <Field
              label="Job opening"
              hint="Optional. Once someone hired from it has pay set up in Payments, their real pay takes over."
            >
              <NativeSelect
                value={openingId}
                onChange={(e) => {
                  setOpeningId(e.target.value);
                  const o = page.openings.find((x) => x.id === e.target.value);
                  if (o && !title.trim()) setTitle(o.title);
                }}
              >
                <option value="">Not for an opening</option>
                {page.openings.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.title}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          <Field label="Role">
            <TextInput
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Frontend developer"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Pay a month (₹)">
              <TextInput
                type="number"
                inputMode="numeric"
                min={1}
                value={pay}
                onChange={(e) => setPay(e.target.value)}
                placeholder="40000"
              />
            </Field>
            <Field label="Starts in">
              <NativeSelect
                value={startMonth}
                onChange={(e) => setStartMonth(e.target.value)}
              >
                {options.map((m) => (
                  <option key={m} value={m}>
                    {longMonthName(m)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <p className="rounded-lg bg-white/[0.04] px-3 py-2 text-xs text-neutral-400 auto-light:bg-black/[0.04] auto-light:text-neutral-600">
            {adds
              ? `Adds ${formatAmount(adds)} to ${page.fy.label}’s forecast, from the pay on 1 ${longMonthName(addMonths(startMonth, 1))}.`
              : `Their first pay falls after ${page.fy.label}, so it adds nothing to this year.`}
          </p>

          {hire &&
            (hire.filled ? (
              <div className="flex items-center gap-3 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-sm">
                <Icon
                  name="check_circle"
                  className="text-[18px] text-emerald-300 auto-light:text-emerald-700"
                />
                <span className="flex-1 text-neutral-200 auto-light:text-neutral-800">
                  Hired{hire.filled.name ? `: ${hire.filled.name}` : ''}.
                  {hire.filled.auto && (
                    <span className="block text-xs text-neutral-500">
                      Spotted from the opening’s onboarding and their pay
                      set-up.
                    </span>
                  )}
                </span>
                {!hire.filled.auto && (
                  <AdminButton
                    size="sm"
                    tone="ghost"
                    loading={saving}
                    onClick={() =>
                      send(
                        { action: 'fill-hire', id: hire.id, filled: false },
                        'Back to planned.',
                      )
                    }
                  >
                    Undo
                  </AdminButton>
                )}
              </div>
            ) : (
              <div
                className={cn(
                  'flex flex-col gap-2 rounded-lg border border-white/[0.07] p-3 auto-light:border-black/[0.08]',
                )}
              >
                <p className="text-xs font-medium uppercase tracking-wide text-neutral-400 auto-light:text-neutral-500">
                  Hired?
                </p>
                <div className="flex items-center gap-2">
                  <NativeSelect
                    value={filledBy}
                    onChange={(e) => setFilledBy(e.target.value)}
                    className="flex-1"
                  >
                    <option value="">Someone not in the portal yet</option>
                    {page.people.map((p) => (
                      <option key={p.userId} value={p.userId}>
                        {p.name}
                      </option>
                    ))}
                  </NativeSelect>
                  <AdminButton
                    size="sm"
                    icon="check"
                    loading={saving}
                    onClick={() =>
                      send(
                        {
                          action: 'fill-hire',
                          id: hire.id,
                          filled: true,
                          userId: filledBy || null,
                        },
                        'Marked as hired.',
                      )
                    }
                  >
                    Mark as hired
                  </AdminButton>
                </div>
                <p className="text-xs text-neutral-500">
                  It stops counting, and their pay set-up in Payments counts
                  instead.
                </p>
              </div>
            ))}
        </div>
      </AdminModal>
      {hire && (
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title={`Remove ${hire.title}?`}
          message="It comes out of the people forecast. The plan itself doesn’t change."
          confirmLabel="Remove"
          loading={saving}
          onConfirm={() =>
            send({ action: 'remove-hire', id: hire.id }, 'Removed.')
          }
        />
      )}
    </>
  );
};
