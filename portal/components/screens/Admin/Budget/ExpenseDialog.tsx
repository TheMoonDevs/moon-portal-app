'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';

import {
  type BillReading,
  type BudgetView,
  expenseBillUrl,
  type ExpenseView,
} from '@/lib/budget/types';
import { formatAmount } from '@/lib/payments/types';
import { PortalSdk } from '@/utils/services/PortalSdk';

import {
  AdminButton,
  AdminModal,
  ConfirmDialog,
  DateInput,
  Field,
  Icon,
  Spin,
  TextInput,
} from '../shared/AdminUI';
import { errorText } from '../Workspace/shared';
import { BudgetCheckNote } from './BudgetCheckNote';
import {
  BILL_ACCEPT,
  CategorySelect,
  uploadBill,
  type UploadedBill,
  viewOf,
} from './shared';

/*
 * Add or change one expense. Adding a bill first lets Claude read it and
 * fill in the rest; the owner checks it and saves.
 */
export const ExpenseDialog = ({
  data,
  expense,
  onClose,
  onDone,
}: {
  data: BudgetView;
  /** null: a new expense. */
  expense: ExpenseView | null;
  onClose: () => void;
  onDone: (next: BudgetView) => void;
}) => {
  const fallbackCategory =
    data.categories.find((c) => c.system === 'other')?.id ?? '';
  const [title, setTitle] = useState(expense?.title ?? '');
  const [vendor, setVendor] = useState(expense?.vendor ?? '');
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '');
  const [spentOn, setSpentOn] = useState(expense?.spentOn ?? data.today);
  const [categoryId, setCategoryId] = useState(
    expense?.categoryId ?? fallbackCategory,
  );
  const [note, setNote] = useState(expense?.note ?? '');
  // undefined: keep the bill it has; null: take it off.
  const [bill, setBill] = useState<UploadedBill | null | undefined>(undefined);
  const [readFromBill, setReadFromBill] = useState(
    expense?.readFromBill ?? false,
  );
  const [reading, setReading] = useState<string | null>(null);
  const [readNote, setReadNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const currentBill =
    bill === undefined ? (expense?.bill ?? null) : (bill ?? null);
  const ready =
    !!title.trim() && Number(amount) > 0 && !!spentOn && !!categoryId;

  /** Fills only the fields still empty, so nothing typed is lost. */
  const fill = (r: BillReading) => {
    const filled: string[] = [];
    if (r.title && !title.trim()) {
      setTitle(r.title);
      filled.push('what it was');
    }
    if (r.vendor && !vendor.trim()) {
      setVendor(r.vendor);
      filled.push('who from');
    }
    const rupees = !r.currency || r.currency === 'INR';
    if (r.amount && rupees && !amount) {
      setAmount(String(r.amount));
      filled.push('the amount');
    }
    if (r.spentOn && (!expense || !spentOn)) {
      setSpentOn(r.spentOn);
      filled.push('the day');
    }
    if (r.categoryId && (!categoryId || categoryId === fallbackCategory)) {
      setCategoryId(r.categoryId);
      filled.push('the category');
    }
    if (filled.length) setReadFromBill(true);
    setReadNote(
      !rupees && r.amount
        ? `The bill is in ${r.currency} (${r.amount}). Enter the rupees that left the bank.`
        : filled.length
          ? `Claude filled in ${filled.join(', ')} from the bill. Check them before saving.`
          : 'Claude couldn’t read much from this bill. Fill it in by hand.',
    );
  };

  const pickFile = async (file: File | null) => {
    if (!file) return;
    try {
      setReading('Uploading the bill…');
      setReadNote(null);
      const up = await uploadBill(data.companyId, file);
      setBill(up);
      if (data.canReadBills) {
        setReading('Reading the bill…');
        const res = await PortalSdk.postData('/api/budget/read-bill', {
          companyId: data.companyId,
          key: up.key,
          type: up.type,
        });
        if (res?.data) fill(res.data as BillReading);
        else
          setReadNote(
            'Claude can’t read this kind of file. Fill it in by hand.',
          );
      }
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setReading(null);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const body = {
        companyId: data.companyId,
        title,
        vendor,
        amount: Number(amount),
        spentOn,
        categoryId,
        note,
        readFromBill,
        ...(bill !== undefined && { bill }),
        view: viewOf(data),
      };
      const res = expense
        ? await PortalSdk.putData(`/api/budget/expenses/${expense.id}`, body)
        : await PortalSdk.postData('/api/budget/expenses', body);
      toast.success(
        expense ? 'Saved.' : `Added ${formatAmount(Number(amount))}.`,
      );
      onDone(res?.data);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!expense) return;
    setDeleting(true);
    try {
      const { period, at } = viewOf(data);
      const res = await PortalSdk.deleteData(
        `/api/budget/expenses/${expense.id}?companyId=${data.companyId}&period=${period}&at=${at}`,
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
        icon="receipt_long"
        title={expense ? 'Expense' : 'Add an expense'}
        description={
          expense
            ? `Added by ${expense.addedByName ?? 'someone'}${expense.subscriptionId ? ', a subscription renewal' : ''}.`
            : 'A bill or anything else the company paid for. Pay and claims come in from Payments on their own.'
        }
        footer={
          <>
            {expense && (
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
              disabled={!ready || !!reading}
              loading={saving}
              onClick={save}
            >
              {expense ? 'Save' : 'Add'}
            </AdminButton>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field
            label="Bill"
            hint={
              data.canReadBills
                ? 'A photo or PDF, under 10 MB. Claude reads it and fills in the rest.'
                : 'A photo or PDF, under 10 MB. Optional.'
            }
          >
            <input
              ref={fileInput}
              type="file"
              accept={BILL_ACCEPT}
              className="hidden"
              onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!!reading}
                onClick={() => fileInput.current?.click()}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-dashed border-white/15 p-3 text-left text-sm text-neutral-300 transition-colors hover:border-white/30 hover:bg-white/[0.03] disabled:opacity-60 auto-light:border-black/15 auto-light:text-neutral-700"
              >
                {reading ? (
                  <Spin className="size-4" />
                ) : (
                  <Icon
                    name={currentBill ? 'description' : 'add_a_photo'}
                    className="text-[20px] text-neutral-400"
                  />
                )}
                <span className="min-w-0 flex-1 truncate">
                  {reading ?? currentBill?.name ?? 'Add a photo or PDF'}
                </span>
                {currentBill && !reading && (
                  <span className="text-xs text-neutral-500">Change</span>
                )}
              </button>
              {expense?.bill && bill === undefined && (
                <AdminButton
                  size="sm"
                  tone="ghost"
                  icon="open_in_new"
                  onClick={() =>
                    window.open(expenseBillUrl(expense.id), '_blank')
                  }
                >
                  Open
                </AdminButton>
              )}
              {currentBill && !reading && (
                <AdminButton
                  size="sm"
                  tone="ghost"
                  icon="close"
                  onClick={() => {
                    setBill(null);
                    setReadNote(null);
                  }}
                >
                  Remove
                </AdminButton>
              )}
            </div>
            {readNote && (
              <p className="flex items-start gap-1.5 rounded-lg bg-sky-500/10 px-3 py-2 text-xs text-sky-200 auto-light:text-sky-800">
                <Icon name="auto_awesome" className="mt-px text-[14px]" />
                {readNote}
              </p>
            )}
          </Field>
          <Field label="What it was">
            <TextInput
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Figma yearly plan"
            />
          </Field>
          <Field label="Who from" hint="Optional: the shop or company paid.">
            <TextInput
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              placeholder="e.g. Figma"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)">
              <TextInput
                type="number"
                inputMode="numeric"
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="12000"
              />
            </Field>
            <Field label="Paid on">
              <DateInput
                value={spentOn}
                max={data.today}
                onChange={(e) => setSpentOn(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Category">
            <CategorySelect
              categories={data.categories}
              value={categoryId}
              onChange={setCategoryId}
              keep={expense?.categoryId}
            />
          </Field>
          <BudgetCheckNote
            companyId={data.companyId}
            params={
              categoryId && spentOn
                ? `categoryId=${categoryId}&on=${spentOn}${expense ? `&except=${expense.id}` : ''}`
                : null
            }
            amount={Number(amount)}
            className="-mt-2"
          />
          <Field label="Note" hint="Optional.">
            <TextInput value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </AdminModal>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this expense?"
        message={`${expense?.title ?? ''}, ${formatAmount(expense?.amount ?? 0)}, comes off the budget.`}
        loading={deleting}
        onConfirm={remove}
      />
    </>
  );
};
