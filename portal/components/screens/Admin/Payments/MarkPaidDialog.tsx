'use client';

import { useState } from 'react';
import { toast } from 'sonner';

import { longDay } from '@/lib/payments/schedule';
import {
  type BankView,
  formatAmount,
  METHOD_LABEL,
  PAY_METHODS,
  type PaymentsView,
  type PaymentView,
  type PayMethod,
} from '@/lib/payments/types';
import { cn } from '@/lib/utils';
import { PortalSdk } from '@/utils/services/PortalSdk';

import {
  AdminButton,
  AdminModal,
  CopyButton,
  DateInput,
  Field,
  NativeSelect,
  TextInput,
} from '../shared/AdminUI';
import { errorText } from '../Workspace/shared';

export type MarkPaidTarget =
  | {
      kind: 'one';
      payment: PaymentView;
      method: PayMethod | null;
      bank: BankView | null;
    }
  | { kind: 'all'; dueOn: string; count: number; total: number };

/** Asks only how it was paid, an optional reference, and the day. */
export const MarkPaidDialog = ({
  companyId,
  target,
  today,
  onClose,
  onDone,
}: {
  companyId: string;
  target: MarkPaidTarget;
  today: string;
  onClose: () => void;
  onDone: (view: PaymentsView) => void;
}) => {
  const [method, setMethod] = useState<PayMethod>(
    (target.kind === 'one' && target.method) || 'BANK',
  );
  const [reference, setReference] = useState('');
  const [paidOn, setPaidOn] = useState(today);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const body = { method, reference, paidOn };
      const res =
        target.kind === 'one'
          ? await PortalSdk.postData(`/api/payments/${target.payment.id}`, {
              action: 'pay',
              ...body,
            })
          : await PortalSdk.postData('/api/payments/pay-all', {
              companyId,
              dueOn: target.dueOn,
              ...body,
            });
      toast.success(
        target.kind === 'one'
          ? `Paid ${target.payment.name}`
          : `Marked ${res?.data?.count ?? target.count} payments paid`,
      );
      onDone(res?.data);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminModal
      open
      onOpenChange={(open) => !open && onClose()}
      size="sm"
      icon="check_circle"
      title={target.kind === 'one' ? 'Mark paid' : 'Mark all paid'}
      description={
        target.kind === 'one'
          ? `${formatAmount(target.payment.total, target.payment.currency)} to ${target.payment.name}`
          : `${target.count} payments, ${formatAmount(target.total)}, due ${longDay(target.dueOn)}`
      }
      footer={
        <>
          <AdminButton tone="ghost" size="sm" onClick={onClose}>
            Cancel
          </AdminButton>
          <AdminButton
            tone="primary"
            size="sm"
            icon="check"
            loading={saving}
            onClick={save}
          >
            Mark paid
          </AdminButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {target.kind === 'one' && <PayTo bank={target.bank} />}
        <Field label="Paid by">
          <NativeSelect
            value={method}
            onChange={(e) => setMethod(e.target.value as PayMethod)}
          >
            {PAY_METHODS.map((m) => (
              <option key={m} value={m}>
                {METHOD_LABEL[m]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field
          label="Reference"
          hint="Optional: the bank UTR or UPI reference, to find it later."
        >
          <TextInput
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="e.g. 4321 8765 0912"
          />
        </Field>
        <Field label="Paid on">
          <DateInput
            value={paidOn}
            max={today}
            onChange={(e) => setPaidOn(e.target.value || today)}
          />
        </Field>
      </div>
    </AdminModal>
  );
};

/** Where to send the money: their own bank details, each easy to copy. */
const PayTo = ({ bank }: { bank: BankView | null }) => {
  const rows: Array<[string, string]> = [];
  if (bank?.accountNumber) {
    if (bank.accountName) rows.push(['Name', bank.accountName]);
    rows.push(['Account', bank.accountNumber]);
    if (bank.ifsc) rows.push(['IFSC', bank.ifsc]);
  }
  if (bank?.upi) rows.push(['UPI', bank.upi]);
  if (!rows.length)
    return (
      <p className="rounded-xl border border-white/[0.07] px-4 py-3 text-xs text-neutral-500">
        No bank details yet. They can add them on their page, under Pay.
      </p>
    );
  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.07]">
      <p className="border-b border-white/[0.05] px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
        Pay to{bank?.bankName ? ` · ${bank.bankName}` : ''}
      </p>
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="flex items-center justify-between gap-3 border-b border-white/[0.05] px-4 py-2 text-sm last:border-b-0"
        >
          <span className="text-neutral-500">{label}</span>
          <span className="flex min-w-0 items-center gap-2">
            <span
              className={cn(
                'truncate text-neutral-100',
                label !== 'Name' && 'font-mono',
              )}
            >
              {value}
            </span>
            {label !== 'Name' && <CopyButton value={value} />}
          </span>
        </div>
      ))}
    </div>
  );
};
