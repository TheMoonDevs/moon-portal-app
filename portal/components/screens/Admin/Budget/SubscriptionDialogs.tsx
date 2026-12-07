'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';

import {
  type BudgetView,
  type SubCycle,
  type SubscriptionView,
} from '@/lib/budget/types';
import { addDays, longDay } from '@/lib/payments/schedule';
import { formatAmount } from '@/lib/payments/types';
import { PortalSdk } from '@/utils/services/PortalSdk';

import {
  AdminButton,
  AdminModal,
  ConfirmDialog,
  DateInput,
  Field,
  Icon,
  Segmented,
  TextInput,
  ToggleSwitch,
} from '../shared/AdminUI';
import { errorText } from '../Workspace/shared';
import {
  BILL_ACCEPT,
  CategorySelect,
  uploadBill,
  type UploadedBill,
  viewOf,
} from './shared';

/** Add or change a subscription. */
export const SubscriptionDialog = ({
  data,
  sub,
  onClose,
  onDone,
}: {
  data: BudgetView;
  sub: SubscriptionView | null;
  onClose: () => void;
  onDone: (next: BudgetView) => void;
}) => {
  const software =
    data.categories.find((c) => c.name === 'Software and tools')?.id ??
    data.categories.find((c) => c.system === 'other')?.id ??
    '';
  const [name, setName] = useState(sub?.name ?? '');
  const [vendor, setVendor] = useState(sub?.vendor ?? '');
  const [amount, setAmount] = useState(sub ? String(sub.amount) : '');
  const [cycle, setCycle] = useState<SubCycle>(sub?.cycle ?? 'MONTHLY');
  const [nextOn, setNextOn] = useState(sub?.nextOn ?? '');
  const [categoryId, setCategoryId] = useState(sub?.categoryId ?? software);
  const [note, setNote] = useState(sub?.note ?? '');
  const [active, setActive] = useState(sub?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const ready = !!name.trim() && Number(amount) > 0 && !!nextOn && !!categoryId;

  const save = async () => {
    setSaving(true);
    try {
      const body = {
        companyId: data.companyId,
        name,
        vendor,
        amount: Number(amount),
        cycle,
        nextOn,
        categoryId,
        note,
        active,
        view: viewOf(data),
      };
      const res = sub
        ? await PortalSdk.putData(`/api/budget/subscriptions/${sub.id}`, body)
        : await PortalSdk.postData('/api/budget/subscriptions', body);
      toast.success(sub ? 'Saved.' : `Added ${name}.`);
      onDone(res?.data);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!sub) return;
    setDeleting(true);
    try {
      const { period, at } = viewOf(data);
      const res = await PortalSdk.deleteData(
        `/api/budget/subscriptions/${sub.id}?companyId=${data.companyId}&period=${period}&at=${at}`,
        null,
      );
      toast.success('Deleted.');
      onDone(res?.data);
    } catch (err) {
      toast.error(errorText(err));
      setDeleting(false);
    }
  };

  return (
    <>
      <AdminModal
        open
        onOpenChange={(open) => !open && onClose()}
        size="sm"
        icon="autorenew"
        title={sub ? sub.name : 'Add a subscription'}
        description="Each renewal counts as still to pay until it is marked renewed. Owners are reminded 3 days before."
        footer={
          <>
            {sub && (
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
              disabled={!ready}
              loading={saving}
              onClick={save}
            >
              {sub ? 'Save' : 'Add'}
            </AdminButton>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Name">
            <TextInput
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Google Workspace"
            />
          </Field>
          <Field label="Who from" hint="Optional.">
            <TextInput
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              placeholder="e.g. Google"
            />
          </Field>
          <Field label="How often">
            <Segmented<SubCycle>
              value={cycle}
              onChange={setCycle}
              options={[
                { value: 'MONTHLY', label: 'Monthly' },
                { value: 'QUARTERLY', label: 'Every 3 months' },
                { value: 'YEARLY', label: 'Yearly' },
              ]}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Price (₹)" hint="With taxes, in rupees.">
              <TextInput
                type="number"
                inputMode="numeric"
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="1500"
              />
            </Field>
            <Field label="Next renewal">
              <DateInput
                value={nextOn}
                onChange={(e) => setNextOn(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Category">
            <CategorySelect
              categories={data.categories}
              value={categoryId}
              onChange={setCategoryId}
              keep={sub?.categoryId}
            />
          </Field>
          <Field label="Note" hint="Optional: the card it's on, who uses it.">
            <TextInput value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {sub && (
            <ToggleSwitch
              checked={active}
              onChange={setActive}
              label="Still running"
              description="Turn off when it is cancelled. Past renewals stay on the budget."
            />
          )}
        </div>
      </AdminModal>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${sub?.name ?? 'this subscription'}?`}
        message="Renewals already marked stay on the budget as expenses. To keep its history, turn off Still running instead."
        loading={deleting}
        onConfirm={remove}
      />
    </>
  );
};

const LATER: Record<SubCycle, string> = {
  MONTHLY: 'a month later',
  QUARTERLY: '3 months later',
  YEARLY: 'a year later',
};

/** Marks one renewal as charged, with what it cost and the bill. */
export const RenewDialog = ({
  data,
  sub,
  onClose,
  onDone,
}: {
  data: BudgetView;
  sub: SubscriptionView;
  onClose: () => void;
  onDone: (next: BudgetView) => void;
}) => {
  const [amount, setAmount] = useState(String(sub.amount));
  const [on, setOn] = useState(
    sub.nextOn > data.today ? data.today : sub.nextOn,
  );
  const [bill, setBill] = useState<UploadedBill | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const changed = Number(amount) !== sub.amount;

  const pickFile = async (file: File | null) => {
    if (!file) return;
    try {
      setBusy('Uploading…');
      setBill(await uploadBill(data.companyId, file));
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setBusy('Saving…');
    try {
      const res = await PortalSdk.postData(
        `/api/budget/subscriptions/${sub.id}`,
        {
          companyId: data.companyId,
          action: 'renewed',
          amount: Number(amount),
          on,
          bill,
          view: viewOf(data),
        },
      );
      toast.success(`${sub.name} marked renewed.`);
      onDone(res?.data);
    } catch (err) {
      toast.error(errorText(err));
      setBusy(null);
    }
  };

  return (
    <AdminModal
      open
      onOpenChange={(open) => !open && onClose()}
      size="sm"
      icon="autorenew"
      title={`${sub.name} renewed`}
      description={`It goes on the budget as spent, and the next renewal is expected ${LATER[sub.cycle]}.`}
      footer={
        <>
          <AdminButton tone="ghost" size="sm" onClick={onClose}>
            Cancel
          </AdminButton>
          <AdminButton
            tone="primary"
            size="sm"
            icon="check"
            disabled={!(Number(amount) > 0) || !on || !!busy}
            loading={busy === 'Saving…'}
            onClick={save}
          >
            Mark renewed
          </AdminButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="It cost (₹)"
            hint={
              changed
                ? `Was ${formatAmount(sub.amount)}. This becomes the price from now on.`
                : undefined
            }
          >
            <TextInput
              type="number"
              inputMode="numeric"
              min={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label="Charged on">
            <DateInput
              value={on}
              max={data.today}
              min={addDays(sub.nextOn, -40)}
              onChange={(e) => setOn(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Bill" hint="Optional: the invoice for this renewal.">
          <input
            ref={fileInput}
            type="file"
            accept={BILL_ACCEPT}
            className="hidden"
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            disabled={!!busy}
            onClick={() => fileInput.current?.click()}
            className="flex w-full items-center gap-2 rounded-xl border border-dashed border-white/15 p-3 text-left text-sm text-neutral-300 transition-colors hover:border-white/30 hover:bg-white/[0.03] auto-light:border-black/15 auto-light:text-neutral-700"
          >
            <Icon
              name={bill ? 'description' : 'add_a_photo'}
              className="text-[20px] text-neutral-400"
            />
            <span className="min-w-0 flex-1 truncate">
              {busy === 'Uploading…'
                ? 'Uploading…'
                : (bill?.name ?? 'Add a photo or PDF')}
            </span>
          </button>
        </Field>
        <p className="text-xs text-neutral-500">
          This renewal was due {longDay(sub.nextOn)}.
        </p>
      </div>
    </AdminModal>
  );
};
