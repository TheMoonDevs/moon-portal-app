'use client';

import { useState } from 'react';
import { toast } from 'sonner';

import { longDay, mondayOnOrAfter } from '@/lib/payments/schedule';
import { formatAmount, type PaymentsView } from '@/lib/payments/types';
import { PortalSdk } from '@/utils/services/PortalSdk';

import { BudgetCheckNote } from '../Budget/BudgetCheckNote';
import {
  AdminButton,
  AdminModal,
  Field,
  NativeSelect,
  TextInput,
} from '../shared/AdminUI';
import { errorText } from '../Workspace/shared';

/** A one-off payment for anyone, paid on the next Monday. */
export const AddPaymentDialog = ({
  data,
  onClose,
  onDone,
}: {
  data: PaymentsView;
  onClose: () => void;
  onDone: (view: PaymentsView) => void;
}) => {
  const [userId, setUserId] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const monday = mondayOnOrAfter(data.today);
  const person = data.people.find((p) => p.userId === userId);
  const ready = !!person && !!title.trim() && Number(amount) > 0;

  const save = async () => {
    setSaving(true);
    try {
      const res = await PortalSdk.postData('/api/payments/one-off', {
        companyId: data.companyId,
        userId,
        title,
        amount: Number(amount),
      });
      toast.success(`Added. ${person?.name} is paid ${longDay(monday)}.`);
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
      icon="add_card"
      title="Add a payment"
      description={`A one-off payment, like a bonus or a refund. It is paid on ${longDay(monday)} with the other Monday payments.`}
      footer={
        <>
          <AdminButton tone="ghost" size="sm" onClick={onClose}>
            Cancel
          </AdminButton>
          <AdminButton
            tone="primary"
            size="sm"
            icon="add"
            disabled={!ready}
            loading={saving}
            onClick={save}
          >
            Add {Number(amount) > 0 ? formatAmount(Number(amount)) : ''}
          </AdminButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Who">
          <NativeSelect
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
          >
            <option value="">Pick someone</option>
            {data.people.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="What for">
          <TextInput
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Diwali bonus"
          />
        </Field>
        <Field label="Amount (₹)">
          <TextInput
            type="number"
            inputMode="numeric"
            min={1}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="5000"
          />
        </Field>
        <BudgetCheckNote
          companyId={data.companyId}
          params="kind=oneoff"
          amount={Number(amount)}
          className="-mt-2"
        />
      </div>
    </AdminModal>
  );
};

/** Who gets the Monday payments task. */
export const MondayTaskDialog = ({
  data,
  onClose,
  onDone,
}: {
  data: PaymentsView;
  onClose: () => void;
  onDone: (view: PaymentsView) => void;
}) => {
  const [userId, setUserId] = useState(
    data.mondayTaskPicked ? (data.mondayTaskUserId ?? '') : '',
  );
  const [saving, setSaving] = useState(false);
  const first = data.owners[0];

  const save = async () => {
    setSaving(true);
    try {
      const res = await PortalSdk.putData('/api/payments/settings', {
        companyId: data.companyId,
        mondayTaskUserId: userId || null,
      });
      toast.success('Saved');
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
      icon="assignment_ind"
      title="Monday payments task"
      description="Claims, trial pay and one-off payments are paid on Mondays. Each Monday with something to pay makes one task listing them, done once all are paid."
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
            Save
          </AdminButton>
        </>
      }
    >
      <Field
        label="Who gets the task"
        hint="Open Monday tasks move to them too."
      >
        <NativeSelect
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
        >
          <option value="">
            {first ? `The first owner (${first.name})` : 'The first owner'}
          </option>
          {data.people.map((p) => (
            <option key={p.userId} value={p.userId}>
              {p.name}
              {p.isOwner ? ' (owner)' : ''}
            </option>
          ))}
        </NativeSelect>
      </Field>
    </AdminModal>
  );
};
