'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { addMonths, longMonthName, monthName } from '@/lib/budget/periods';
import type { BalanceView, CashView } from '@/lib/budget/types';
import { formatAmount } from '@/lib/payments/types';
import { cn } from '@/lib/utils';
import { PortalSdk } from '@/utils/services/PortalSdk';

import {
  AdminButton,
  AdminModal,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconAction,
  Panel,
  PanelHeader,
  SkeletonRows,
  StatCard,
  TextInput,
} from '../shared/AdminUI';
import { errorText } from '../Workspace/shared';

/*
 * Budget > Cash: the bank balance typed in on the 1st of each month, the
 * monthly burn (average spending of the last three full months) and how
 * many months the money lasts at that burn.
 */

const firstOf = (month: string) => `1 ${longMonthName(month)}`;

export const CashTab = ({ companyId }: { companyId: string }) => {
  const [data, setData] = useState<CashView | null>(null);
  const [editing, setEditing] = useState<BalanceView | 'new' | null>(null);
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await PortalSdk.getData(
        `/api/budget/cash?companyId=${companyId}`,
        null,
      );
      setData(res?.data ?? null);
    } catch (err) {
      toast.error(errorText(err));
    }
  }, [companyId]);

  useEffect(() => {
    load();
  }, [load]);

  if (!data)
    return (
      <Panel>
        <SkeletonRows rows={4} />
      </Panel>
    );

  const saveMissing = async () => {
    if (!data.missing) return;
    setSaving(true);
    try {
      const res = await PortalSdk.postData('/api/budget/cash', {
        companyId,
        month: data.missing,
        amount: Number(amount),
      });
      setData(res?.data);
      setAmount('');
      toast.success('Saved.');
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const { latest, burn, runway } = data;
  const spentIn = (month: string) =>
    data.spending.find((m) => m.month === month)?.spent ?? null;
  const runwayTone =
    !runway || runway.months >= 6
      ? 'positive'
      : runway.months >= 3
        ? 'warning'
        : 'danger';

  return (
    <div className="flex flex-col gap-5">
      {data.missing && (
        <Panel className="border-sky-500/25">
          <div className="flex flex-wrap items-center gap-4 px-5 py-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-[20px] text-sky-300 auto-light:text-sky-700">
              <Icon name="account_balance" />
            </span>
            <div className="min-w-[200px] flex-1">
              <p className="text-sm font-medium text-neutral-100 auto-light:text-neutral-900">
                What’s in the bank on {firstOf(data.missing)}?
              </p>
              <p className="text-xs text-neutral-500">
                {latest
                  ? `Last typed in: ${formatAmount(latest.amount)} on ${firstOf(latest.month)}.`
                  : 'Type it in once a month and the runway works itself out.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <TextInput
                type="number"
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && amount && saveMissing()}
                placeholder="Balance (₹)"
                className="w-44"
                aria-label={`Bank balance on ${firstOf(data.missing)}`}
              />
              <AdminButton
                tone="primary"
                size="sm"
                icon="check"
                disabled={amount === ''}
                loading={saving}
                onClick={saveMissing}
              >
                Save
              </AdminButton>
            </div>
          </div>
        </Panel>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          icon="account_balance"
          tone="info"
          label="In the bank"
          value={latest ? formatAmount(latest.amount) : 'Not typed in'}
          hint={
            latest ? `on ${firstOf(latest.month)}` : 'on the 1st of the month'
          }
        />
        <StatCard
          icon="local_fire_department"
          tone="warning"
          label="Spending a month"
          value={burn ? formatAmount(burn.average) : 'Not yet'}
          hint={
            burn
              ? burn.months.length === 1
                ? `in ${monthName(burn.months[0], true)}`
                : `average of ${monthName(burn.months[0])}–${monthName(burn.months[burn.months.length - 1], true)}`
              : 'needs a full month of spending'
          }
        />
        <StatCard
          icon="hourglass_bottom"
          tone={runwayTone}
          label="Runway"
          value={
            runway
              ? `${runway.months} ${runway.months === 1 ? 'month' : 'months'}`
              : '–'
          }
          hint={
            runway
              ? `to about ${monthName(runway.until, true)}, if no money comes in`
              : !latest
                ? 'type in a balance to see it'
                : 'needs a month of spending'
          }
        />
      </div>

      <Panel>
        <PanelHeader
          title="Bank balance by month"
          description="On the 1st of each month, beside what was spent in the month before."
          actions={
            <AdminButton size="sm" icon="add" onClick={() => setEditing('new')}>
              Add a month
            </AdminButton>
          }
        />
        {data.balances.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-neutral-500">
                  <th className="px-5 py-2 font-medium">On</th>
                  <th className="px-5 py-2 text-right font-medium">Balance</th>
                  <th className="px-5 py-2 text-right font-medium">
                    Change in the month before
                  </th>
                  <th className="px-5 py-2 text-right font-medium">
                    Spent in the month before
                  </th>
                  <th className="w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] auto-light:divide-black/[0.06]">
                {data.balances.map((b) => {
                  const before = data.balances.find(
                    (x) => x.month === addMonths(b.month, -1),
                  );
                  const change = before ? b.amount - before.amount : null;
                  const spent = spentIn(addMonths(b.month, -1));
                  return (
                    <tr
                      key={b.month}
                      className="text-neutral-300 auto-light:text-neutral-700"
                    >
                      <td className="px-5 py-2.5">
                        <span className="text-neutral-100 auto-light:text-neutral-900">
                          {firstOf(b.month)}
                        </span>
                        {(b.note || b.byName) && (
                          <span className="block text-xs text-neutral-500">
                            {b.note ?? `by ${b.byName}`}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-2.5 text-right font-medium tabular-nums text-neutral-100 auto-light:text-neutral-900">
                        {formatAmount(b.amount)}
                      </td>
                      <td
                        className={cn(
                          'px-5 py-2.5 text-right tabular-nums',
                          change !== null &&
                            change < 0 &&
                            'text-neutral-400 auto-light:text-neutral-600',
                        )}
                      >
                        {change === null
                          ? '–'
                          : `${change > 0 ? '+' : change < 0 ? '−' : ''}${formatAmount(Math.abs(change))}`}
                      </td>
                      <td className="px-5 py-2.5 text-right tabular-nums">
                        {spent === null ? '–' : formatAmount(spent)}
                      </td>
                      <td className="pr-3 text-right">
                        <IconAction
                          icon="edit"
                          label={`Change the balance on ${firstOf(b.month)}`}
                          onClick={() => setEditing(b)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon="account_balance"
            title="No balances yet"
            description="Type in what was in the bank on the 1st of this month. Earlier months can be added too."
          />
        )}
        <p className="flex items-start gap-1.5 border-t border-white/[0.05] px-5 py-3 text-xs text-neutral-500 auto-light:border-black/[0.06]">
          <Icon name="info" className="mt-px text-[15px]" />
          Spending is pay marked paid in Payments and the expenses typed in
          here. Money coming in isn’t kept yet, so the runway is the careful
          answer: how long the money lasts if nothing came in.
        </p>
      </Panel>

      {editing && (
        <BalanceDialog
          companyId={companyId}
          today={data.today}
          balance={editing === 'new' ? null : editing}
          taken={data.balances.map((b) => b.month)}
          onClose={() => setEditing(null)}
          onDone={(next) => {
            setData(next);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
};

const BalanceDialog = ({
  companyId,
  today,
  balance,
  taken,
  onClose,
  onDone,
}: {
  companyId: string;
  today: string;
  balance: BalanceView | null;
  taken: string[];
  onClose: () => void;
  onDone: (next: CashView) => void;
}) => {
  const thisMonth = today.slice(0, 7);
  const firstFree = (() => {
    for (let i = 0; i < 36; i++) {
      const m = addMonths(`${thisMonth}-01`, -i);
      if (!taken.includes(m)) return m.slice(0, 7);
    }
    return thisMonth;
  })();
  const [month, setMonth] = useState(balance?.month.slice(0, 7) ?? firstFree);
  const [amount, setAmount] = useState(balance ? String(balance.amount) : '');
  const [note, setNote] = useState(balance?.note ?? '');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const clash = !balance && taken.includes(`${month}-01`);

  const send = async (body: Record<string, unknown>, done: string) => {
    setSaving(true);
    try {
      const res = await PortalSdk.postData('/api/budget/cash', {
        companyId,
        ...body,
      });
      toast.success(done);
      onDone(res?.data);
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
        icon="account_balance"
        title={balance ? `Balance on ${firstOf(balance.month)}` : 'Add a month'}
        description="What was in the company’s bank accounts on the 1st of the month."
        footer={
          <>
            {balance && (
              <AdminButton
                tone="ghost"
                size="sm"
                icon="delete"
                className="mr-auto"
                onClick={() => setConfirmDelete(true)}
              >
                Delete
              </AdminButton>
            )}
            <AdminButton tone="ghost" size="sm" onClick={onClose}>
              Cancel
            </AdminButton>
            <AdminButton
              tone="primary"
              size="sm"
              icon="check"
              disabled={amount === '' || !month}
              loading={saving}
              onClick={() =>
                send(
                  { month: `${month}-01`, amount: Number(amount), note },
                  'Saved.',
                )
              }
            >
              Save
            </AdminButton>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {!balance && (
            <Field
              label="Month"
              hint={
                clash
                  ? 'That month has a balance already: saving replaces it.'
                  : undefined
              }
            >
              <TextInput
                type="month"
                value={month}
                max={thisMonth}
                onChange={(e) => setMonth(e.target.value)}
              />
            </Field>
          )}
          <Field
            label="Balance (₹)"
            hint="All the company’s accounts together."
          >
            <TextInput
              type="number"
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              autoFocus
            />
          </Field>
          <Field label="Note" hint="Optional.">
            <TextInput
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. after the client payment came in"
            />
          </Field>
        </div>
      </AdminModal>
      {balance && (
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title={`Delete the balance on ${firstOf(balance.month)}?`}
          loading={saving}
          onConfirm={() =>
            send({ month: balance.month, remove: true }, 'Deleted.')
          }
        />
      )}
    </>
  );
};
