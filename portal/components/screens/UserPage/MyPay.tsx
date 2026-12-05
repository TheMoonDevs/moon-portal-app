'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { longDay, mondayOnOrAfter, shortDay } from '@/lib/payments/schedule';
import {
  type BankDetails,
  type BankView,
  CLAIM_KIND_LABEL,
  type ClaimKind,
  type ClaimView,
  CYCLE_PER,
  formatAmount,
  LINE_LABEL,
  maskAccount,
  type MyPayView,
  signedAmount,
  slipUrl,
} from '@/lib/payments/types';
import { cn } from '@/lib/utils';
import { PortalSdk } from '@/utils/services/PortalSdk';

import { billUrl, ClaimStatusPill } from '../Admin/Payments/ClaimsList';
import {
  AdminButton,
  AdminModal,
  DateInput,
  EmptyState,
  Field,
  Icon,
  IconAction,
  NativeSelect,
  Panel,
  PanelHeader,
  Pill,
  Segmented,
  SkeletonRows,
  TextInput,
} from '../Admin/shared/AdminUI';
import { errorText } from '../Admin/Workspace/shared';

/*
 * My pay (/user?tab=pay): what you are paid in each company and when, the
 * payments coming to you and those already paid, and your claims. Ask for
 * a payment (a reimbursement with its bill, or something else) here; an
 * owner approves it and it is paid on the next Monday.
 */

export const MyPayPanel = () => {
  const [data, setData] = useState<MyPayView | null>(null);
  const [asking, setAsking] = useState(false);
  const [editingBank, setEditingBank] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await PortalSdk.getData('/api/me/pay', null);
      setData(res?.data ?? null);
    } catch (err) {
      toast.error(errorText(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const withdraw = async (c: ClaimView) => {
    try {
      const res = await PortalSdk.deleteData(`/api/me/pay/claims/${c.id}`, {});
      setData(res?.data ?? null);
      toast.success('Taken back');
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  if (!data)
    return (
      <Panel>
        <SkeletonRows rows={4} />
      </Panel>
    );

  const paidIn = data.companies.filter((c) => c.pay);
  const due = data.payments
    .filter((p) => p.status === 'DUE')
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const done = data.payments.filter((p) => p.status !== 'DUE');

  return (
    <div className="flex flex-col gap-4">
      <Panel>
        <PanelHeader
          title="Your pay"
          description={
            paidIn.length
              ? 'Only you and those who handle pay in the company see this.'
              : 'No pay is set up for you. Ask an owner if that looks wrong.'
          }
          actions={
            data.companies.length ? (
              <AdminButton
                size="sm"
                tone="primary"
                icon="add"
                onClick={() => setAsking(true)}
              >
                Ask for a payment
              </AdminButton>
            ) : null
          }
        />
        {paidIn.length > 0 && (
          <div className="divide-y divide-white/[0.05]">
            {paidIn.map(({ companyId, companyName, pay }) => (
              <div
                key={companyId}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-neutral-100">
                    {companyName}
                  </p>
                  <p className="text-xs text-neutral-500">
                    {formatAmount(pay!.amount, pay!.currency)}{' '}
                    {CYCLE_PER[pay!.cycle]}
                  </p>
                </div>
                {pay!.next ? (
                  <div className="text-right">
                    <p className="text-[11px] uppercase tracking-wide text-neutral-500">
                      Next pay
                    </p>
                    <p className="text-sm text-neutral-200">
                      {longDay(pay!.next.dueOn)} ·{' '}
                      <span className="font-semibold tabular-nums text-white">
                        {formatAmount(pay!.next.amount, pay!.currency)}
                      </span>
                    </p>
                  </div>
                ) : (
                  <Pill tone="neutral">No more pay dates</Pill>
                )}
              </div>
            ))}
          </div>
        )}
      </Panel>

      {data.claims.length > 0 && (
        <Panel>
          <PanelHeader
            title="Your claims"
            description="Approved claims are paid on the Monday after."
          />
          <div className="divide-y divide-white/[0.05]">
            {data.claims.map((c) => (
              <div key={c.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-neutral-100">
                    {c.title}
                  </p>
                  <p className="truncate text-xs text-neutral-500">
                    {c.companyName ? `${c.companyName} · ` : ''}
                    {CLAIM_KIND_LABEL[c.kind]} · asked{' '}
                    {shortDay(c.createdAt.slice(0, 10))}
                    {c.declineReason ? ` · ${c.declineReason}` : ''}
                    {c.approveNote ? ` · ${c.approveNote}` : ''}
                  </p>
                </div>
                <ClaimStatusPill claim={c} today={data.today} />
                <p className="text-sm font-semibold tabular-nums text-white">
                  {formatAmount(c.approvedAmount ?? c.amount, c.currency)}
                </p>
                {c.bill && (
                  <a
                    href={billUrl(c.id)}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open the bill"
                    className="flex size-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-white/10 hover:text-white"
                  >
                    <Icon name="attach_file" className="text-[18px]" />
                  </a>
                )}
                {c.status === 'PENDING' && (
                  <IconAction
                    icon="undo"
                    label="Take it back"
                    onClick={() => withdraw(c)}
                  />
                )}
              </div>
            ))}
          </div>
        </Panel>
      )}

      <Panel>
        <PanelHeader title="Payments to you" />
        {!data.payments.length ? (
          <EmptyState
            icon="account_balance_wallet"
            title="No payments yet"
            description="Pay and approved claims show here once they are due."
          />
        ) : (
          <div className="divide-y divide-white/[0.05]">
            {[...due, ...done].map((p) => (
              <div key={p.id} className="px-5 py-3">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-neutral-100">
                      {p.label}
                    </p>
                    <p className="truncate text-xs text-neutral-500">
                      {p.companyName}
                      {p.baseNote ? ` · ${p.baseNote}` : ''}
                    </p>
                  </div>
                  {p.status === 'PAID' ? (
                    <Pill tone="positive" icon="check">
                      Paid {p.paid ? shortDay(p.paid.on) : ''}
                    </Pill>
                  ) : p.status === 'SKIPPED' ? (
                    <Pill tone="neutral">Not paid</Pill>
                  ) : (
                    <Pill
                      tone={p.dueOn < data.today ? 'warning' : 'info'}
                      icon="event"
                    >
                      {shortDay(p.dueOn)}
                    </Pill>
                  )}
                  <p className="w-24 text-right text-sm font-semibold tabular-nums text-white">
                    {formatAmount(p.total, p.currency)}
                  </p>
                  {p.slip ? (
                    <a
                      href={slipUrl(p.id)}
                      target="_blank"
                      rel="noreferrer"
                      title={`${p.slip.title} ${p.slip.number}`}
                      className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-neutral-300 ring-1 ring-white/10 hover:bg-white/[0.06]"
                    >
                      <Icon name="download" className="text-[15px]" />
                      {p.slip.title === 'Payslip' ? 'Payslip' : 'Receipt'}
                    </a>
                  ) : (
                    <span className="w-[86px]" />
                  )}
                </div>
                {p.lines.length > 0 && (
                  <ul className="mt-1.5 space-y-0.5 text-xs text-neutral-500">
                    {p.lines.map((l) => (
                      <li key={l.id} className="flex justify-between gap-3">
                        <span className="truncate">
                          {LINE_LABEL[l.kind]}: {l.reason}
                        </span>
                        <span
                          className={cn(
                            'tabular-nums',
                            l.amount < 0 ? 'text-rose-300' : 'text-emerald-300',
                          )}
                        >
                          {signedAmount(l.amount, p.currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </Panel>

      <BankPanel bank={data.bank} onEdit={() => setEditingBank(true)} />

      {editingBank && (
        <BankDialog
          bank={data.bank}
          onClose={() => setEditingBank(false)}
          onDone={(next) => {
            setData(next);
            setEditingBank(false);
          }}
        />
      )}

      {asking && (
        <AskDialog
          data={data}
          onClose={() => setAsking(false)}
          onDone={(next) => {
            setData(next);
            setAsking(false);
          }}
        />
      )}
    </div>
  );
};

/* ------------------------------ ask to be paid ---------------------------- */

const BILL_ACCEPT =
  'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';
const typeOf = (f: File) => {
  if (f.type) return f.type;
  const ext = f.name.split('.').pop()?.toLowerCase();
  return ext === 'heic' || ext === 'heif' ? `image/${ext}` : '';
};

const AskDialog = ({
  data,
  onClose,
  onDone,
}: {
  data: MyPayView;
  onClose: () => void;
  onDone: (view: MyPayView) => void;
}) => {
  const [companyId, setCompanyId] = useState(
    data.companies[0]?.companyId ?? '',
  );
  const [kind, setKind] = useState<ClaimKind>('REIMBURSEMENT');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [spentOn, setSpentOn] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const monday = mondayOnOrAfter(data.today);
  const ready =
    !!companyId &&
    !!title.trim() &&
    Number(amount) > 0 &&
    (kind === 'OTHER' || !!file);

  const send = async () => {
    try {
      let bill = null;
      if (file) {
        setBusy('Uploading the bill…');
        const type = typeOf(file);
        const up = await PortalSdk.postData('/api/me/pay/upload', {
          companyId,
          fileName: file.name,
          fileType: type,
          size: file.size,
        });
        const put = await fetch(up.data.url, {
          method: 'PUT',
          headers: up.data.headers,
          body: file,
        });
        if (!put.ok) throw new Error('The bill did not upload. Try again.');
        bill = { key: up.data.key, name: file.name, type, size: file.size };
      }
      setBusy('Sending…');
      const res = await PortalSdk.postData('/api/me/pay', {
        companyId,
        kind,
        title,
        amount: Number(amount),
        spentOn: spentOn || null,
        note,
        bill,
      });
      toast.success('Sent. The owners have been told.');
      onDone(res?.data);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <AdminModal
      open
      onOpenChange={(open) => !open && onClose()}
      size="sm"
      icon="receipt_long"
      title="Ask for a payment"
      description={`If an owner approves it by ${longDay(monday)}, it is paid that day.`}
      footer={
        <>
          <AdminButton tone="ghost" size="sm" onClick={onClose}>
            Cancel
          </AdminButton>
          <AdminButton
            tone="primary"
            size="sm"
            icon="send"
            disabled={!ready}
            loading={!!busy}
            onClick={send}
          >
            {busy ?? 'Send'}
          </AdminButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {data.companies.length > 1 && (
          <Field label="Company">
            <NativeSelect
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
            >
              {data.companies.map((c) => (
                <option key={c.companyId} value={c.companyId}>
                  {c.companyName}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        <Segmented<ClaimKind>
          value={kind}
          onChange={setKind}
          options={[
            {
              value: 'REIMBURSEMENT',
              label: 'Pay me back',
              icon: 'receipt',
            },
            { value: 'OTHER', label: 'Something else', icon: 'payments' },
          ]}
        />
        <Field label="What for">
          <TextInput
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              kind === 'REIMBURSEMENT'
                ? 'e.g. Taxi to the client office'
                : 'e.g. Weekend release work'
            }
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
              placeholder="850"
            />
          </Field>
          <Field label="Spent on">
            <DateInput
              value={spentOn}
              max={data.today}
              onChange={(e) => setSpentOn(e.target.value)}
            />
          </Field>
        </div>
        <Field
          label="Bill"
          hint={
            kind === 'REIMBURSEMENT'
              ? 'A photo or PDF of the bill or receipt, under 10 MB.'
              : 'Optional.'
          }
        >
          <input
            ref={fileInput}
            type="file"
            accept={BILL_ACCEPT}
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="flex w-full items-center gap-2 rounded-xl border border-dashed border-white/15 p-3 text-left text-sm text-neutral-300 transition-colors hover:border-white/30 hover:bg-white/[0.03]"
          >
            <Icon
              name={file ? 'description' : 'add_a_photo'}
              className="text-[20px] text-neutral-400"
            />
            <span className="min-w-0 flex-1 truncate">
              {file ? file.name : 'Add a photo or PDF'}
            </span>
            {file && <span className="text-xs text-neutral-500">Change</span>}
          </button>
        </Field>
        <Field label="Note" hint="Optional: anything the owner should know.">
          <TextInput value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </AdminModal>
  );
};

/* ------------------------------ bank details ------------------------------ */

const BankPanel = ({
  bank,
  onEdit,
}: {
  bank: BankView | null;
  onEdit: () => void;
}) => {
  const rows: Array<[string, string]> = [];
  if (bank?.accountNumber)
    rows.push([
      'Bank account',
      `${bank.accountName ?? ''} · ${bank.bankName || bank.ifsc || ''} ${maskAccount(bank.accountNumber)}`,
    ]);
  if (bank?.upi) rows.push(['UPI', bank.upi]);
  if (bank?.pan) rows.push(['PAN', bank.pan]);
  return (
    <Panel>
      <PanelHeader
        title="Where you're paid"
        description="Only you and those who handle pay see these. They go on your payslips."
        actions={
          <AdminButton size="sm" icon="edit" onClick={onEdit}>
            {rows.length ? 'Change' : 'Add'}
          </AdminButton>
        }
      />
      {rows.length ? (
        <div className="divide-y divide-white/[0.05]">
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="flex items-center justify-between gap-4 px-5 py-3 text-sm"
            >
              <span className="text-neutral-500">{label}</span>
              <span className="truncate text-neutral-200">{value}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="px-5 pb-4 text-sm text-neutral-500">
          No bank account or UPI ID yet.
        </p>
      )}
    </Panel>
  );
};

const BankDialog = ({
  bank,
  onClose,
  onDone,
}: {
  bank: BankView | null;
  onClose: () => void;
  onDone: (view: MyPayView) => void;
}) => {
  const [form, setForm] = useState<Record<keyof BankDetails, string>>({
    pan: bank?.pan ?? '',
    accountName: bank?.accountName ?? '',
    accountNumber: bank?.accountNumber ?? '',
    ifsc: bank?.ifsc ?? '',
    bankName: bank?.bankName ?? '',
    upi: bank?.upi ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const field =
    (key: keyof BankDetails) => (e: React.ChangeEvent<HTMLInputElement>) => {
      setForm((f) => ({ ...f, [key]: e.target.value }));
      setErrors(({ [key]: _, ...rest }) => rest);
    };

  const save = async () => {
    setSaving(true);
    try {
      const res = await PortalSdk.putData('/api/me/pay/bank', form);
      toast.success('Saved');
      onDone(res?.data);
    } catch (err) {
      const fields = (err as { errors?: Record<string, string> } | null)
        ?.errors;
      if (fields) setErrors(fields);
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
      icon="account_balance"
      title="Where you're paid"
      description="Used by every company that pays you. Leave a field blank to remove it."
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
      <div className="flex flex-col gap-4">
        <Field label="Name on the account" error={errors.accountName}>
          <TextInput value={form.accountName} onChange={field('accountName')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Account number" error={errors.accountNumber}>
            <TextInput
              inputMode="numeric"
              autoComplete="off"
              value={form.accountNumber}
              onChange={field('accountNumber')}
            />
          </Field>
          <Field label="IFSC" error={errors.ifsc}>
            <TextInput
              autoComplete="off"
              placeholder="HDFC0001234"
              value={form.ifsc}
              onChange={field('ifsc')}
            />
          </Field>
        </div>
        <Field label="Bank" hint="Optional.">
          <TextInput
            placeholder="e.g. HDFC Bank"
            value={form.bankName}
            onChange={field('bankName')}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="UPI ID" error={errors.upi}>
            <TextInput
              autoComplete="off"
              placeholder="name@okhdfc"
              value={form.upi}
              onChange={field('upi')}
            />
          </Field>
          <Field label="PAN" error={errors.pan}>
            <TextInput
              autoComplete="off"
              placeholder="ABCDE1234F"
              value={form.pan}
              onChange={field('pan')}
            />
          </Field>
        </div>
      </div>
    </AdminModal>
  );
};
