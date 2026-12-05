'use client';

import { useState } from 'react';
import { toast } from 'sonner';

import { longDay, mondayOnOrAfter, shortDay } from '@/lib/payments/schedule';
import {
  CLAIM_KIND_LABEL,
  type ClaimView,
  formatAmount,
  type PaymentsView,
} from '@/lib/payments/types';
import { PortalSdk } from '@/utils/services/PortalSdk';

import { BudgetCheckNote } from '../Budget/BudgetCheckNote';
import {
  AdminButton,
  AdminModal,
  EmptyState,
  Field,
  Icon,
  Panel,
  PanelHeader,
  Pill,
  TextInput,
  UserAvatar,
} from '../shared/AdminUI';
import { errorText } from '../Workspace/shared';

/*
 * Claims: what people asked to be paid (a reimbursement with its bill, or
 * something else). Approving puts it on the next Monday; declining tells
 * them why.
 */

export const billUrl = (claimId: string) =>
  `/api/payments/claims/${claimId}/bill`;

export const ClaimStatusPill = ({
  claim: c,
  today,
}: {
  claim: ClaimView;
  today: string;
}) => {
  if (c.status === 'PENDING')
    return (
      <Pill tone="warning" icon="hourglass_top">
        Waiting
      </Pill>
    );
  if (c.status === 'DECLINED')
    return (
      <Pill tone="danger" icon="close">
        Declined
      </Pill>
    );
  if (c.status === 'WITHDRAWN') return <Pill tone="neutral">Taken back</Pill>;
  if (c.payment?.status === 'PAID')
    return (
      <Pill tone="positive" icon="check">
        Paid {c.payment.paidOn ? shortDay(c.payment.paidOn) : ''}
      </Pill>
    );
  if (c.payment?.status === 'SKIPPED')
    return <Pill tone="neutral">Approved, not paid</Pill>;
  return (
    <Pill
      tone={c.payment && c.payment.dueOn < today ? 'danger' : 'info'}
      icon="event"
    >
      To pay {c.payment ? shortDay(c.payment.dueOn) : 'Monday'}
    </Pill>
  );
};

export const ClaimsList = ({
  data,
  canEdit,
  onOpen,
}: {
  data: PaymentsView;
  canEdit: boolean;
  onOpen: (id: string) => void;
}) => {
  const pending = data.claims.filter((c) => c.status === 'PENDING');
  const decided = data.claims.filter((c) => c.status !== 'PENDING');
  const monday = mondayOnOrAfter(data.today);
  return (
    <div className="flex flex-col gap-4">
      <Panel>
        <PanelHeader
          title="Waiting for a decision"
          description={
            pending.length
              ? `${pending.length} ${pending.length === 1 ? 'claim' : 'claims'} · ${formatAmount(pending.reduce((s, c) => s + c.amount, 0))}. Approved today, paid ${longDay(monday)}.`
              : 'Anyone in the company can ask from My pay, with a photo of the bill.'
          }
        />
        {!pending.length ? (
          <EmptyState
            icon="receipt_long"
            title="No claims waiting"
            description="New claims show here, and owners are told when one comes in."
          />
        ) : (
          <div className="divide-y divide-white/[0.05]">
            {pending.map((c) => (
              <ClaimRow
                key={c.id}
                claim={c}
                today={data.today}
                onOpen={() => onOpen(c.id)}
                action={
                  canEdit ? (
                    <AdminButton
                      size="sm"
                      tone="secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(c.id);
                      }}
                    >
                      Review
                    </AdminButton>
                  ) : null
                }
              />
            ))}
          </div>
        )}
      </Panel>

      {decided.length > 0 && (
        <Panel>
          <PanelHeader title="Decided" description="The last four months." />
          <div className="divide-y divide-white/[0.05]">
            {decided.map((c) => (
              <ClaimRow
                key={c.id}
                claim={c}
                today={data.today}
                onOpen={() => onOpen(c.id)}
              />
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
};

const ClaimRow = ({
  claim: c,
  today,
  onOpen,
  action,
}: {
  claim: ClaimView;
  today: string;
  onOpen: () => void;
  action?: React.ReactNode;
}) => {
  const amount = c.approvedAmount ?? c.amount;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      className="flex cursor-pointer items-center gap-3 px-5 py-3 transition-colors hover:bg-white/[0.03] focus-visible:bg-white/[0.04] focus-visible:outline-none"
    >
      <UserAvatar src={c.avatar} name={c.name} size={36} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-neutral-100">
          {c.title}
        </p>
        <p className="truncate text-xs text-neutral-500">
          {c.name} · {CLAIM_KIND_LABEL[c.kind]}
          {c.spentOn ? ` · spent ${shortDay(c.spentOn)}` : ''}
          {c.bill ? ' · bill attached' : ''}
        </p>
      </div>
      {c.status !== 'PENDING' && (
        <span className="hidden sm:block">
          <ClaimStatusPill claim={c} today={today} />
        </span>
      )}
      <div className="text-right">
        <p className="text-sm font-semibold tabular-nums text-white">
          {formatAmount(amount, c.currency)}
        </p>
        {c.approvedAmount !== null && c.approvedAmount !== c.amount && (
          <p className="text-[11px] text-neutral-500 line-through">
            {formatAmount(c.amount, c.currency)}
          </p>
        )}
      </div>
      {action}
    </div>
  );
};

/* ------------------------------ claim dialog ------------------------------ */

export const ClaimDialog = ({
  claim: c,
  today,
  canEdit,
  onClose,
  onChanged,
}: {
  claim: ClaimView;
  today: string;
  canEdit: boolean;
  onClose: () => void;
  onChanged: (view: PaymentsView) => void;
}) => {
  const [amount, setAmount] = useState(String(c.amount));
  const [note, setNote] = useState('');
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null);
  const pending = c.status === 'PENDING';
  const monday = mondayOnOrAfter(today);
  const changed = Number(amount) !== c.amount;

  const decide = async (action: 'approve' | 'decline') => {
    setBusy(action);
    try {
      const res = await PortalSdk.postData(
        `/api/payments/claims/${c.id}`,
        action === 'approve'
          ? { action, amount: Number(amount), note }
          : { action, reason },
      );
      toast.success(
        action === 'approve'
          ? `Approved. ${c.name} is paid ${longDay(monday)}.`
          : `Declined. ${c.name} has been told why.`,
      );
      onChanged(res?.data);
      onClose();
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
      size="md"
      icon="receipt_long"
      title={c.title}
      description={`${c.name} · ${CLAIM_KIND_LABEL[c.kind]} · asked ${longDay(c.createdAt.slice(0, 10))}`}
      footer={
        canEdit && pending ? (
          declining ? (
            <>
              <AdminButton
                tone="ghost"
                size="sm"
                onClick={() => setDeclining(false)}
              >
                Back
              </AdminButton>
              <AdminButton
                tone="danger"
                size="sm"
                icon="close"
                disabled={!reason.trim()}
                loading={busy === 'decline'}
                onClick={() => decide('decline')}
              >
                Decline
              </AdminButton>
            </>
          ) : (
            <>
              <AdminButton
                tone="ghost"
                size="sm"
                icon="close"
                onClick={() => setDeclining(true)}
              >
                Decline
              </AdminButton>
              <AdminButton
                tone="primary"
                size="sm"
                icon="check"
                disabled={!(Number(amount) > 0)}
                loading={busy === 'approve'}
                onClick={() => decide('approve')}
              >
                Approve {Number(amount) > 0 ? formatAmount(Number(amount)) : ''}
              </AdminButton>
            </>
          )
        ) : undefined
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <ClaimStatusPill claim={c} today={today} />
          {c.decidedByName && (
            <span className="text-xs text-neutral-500">
              by {c.decidedByName}
              {c.decidedAt ? ` · ${shortDay(c.decidedAt.slice(0, 10))}` : ''}
            </span>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-white/[0.07]">
          <Detail label="Asked for">
            <span className="font-semibold tabular-nums text-white">
              {formatAmount(c.amount, c.currency)}
            </span>
          </Detail>
          {c.approvedAmount !== null && (
            <Detail label="Approved">
              <span className="font-semibold tabular-nums text-white">
                {formatAmount(c.approvedAmount, c.currency)}
              </span>
            </Detail>
          )}
          {c.spentOn && <Detail label="Spent on">{longDay(c.spentOn)}</Detail>}
          {c.note && <Detail label="Note">{c.note}</Detail>}
          {c.approveNote && (
            <Detail label="Why the amount changed">{c.approveNote}</Detail>
          )}
          {c.declineReason && (
            <Detail label="Why declined">{c.declineReason}</Detail>
          )}
          <Detail label="Bill">
            {c.bill ? (
              <a
                href={billUrl(c.id)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200"
              >
                <Icon name="open_in_new" className="text-[16px]" />
                {c.bill.name}
              </a>
            ) : (
              <span className="text-neutral-500">None attached</span>
            )}
          </Detail>
        </div>

        {canEdit && pending && !declining && (
          <div className="flex flex-col gap-4 rounded-xl border border-white/[0.07] p-4">
            <Field
              label="Amount to pay"
              hint={
                changed
                  ? `They asked for ${formatAmount(c.amount)}.`
                  : `Paid on ${longDay(monday)}, with the other Monday payments.`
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
            {c.currency === 'INR' && (
              <BudgetCheckNote
                companyId={c.companyId}
                params="kind=claim"
                amount={Number(amount)}
                className="-mt-2"
              />
            )}
            {changed && (
              <Field
                label="Why the amount changed"
                hint={`${c.name} sees this.`}
              >
                <TextInput
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Only the taxi fare is covered"
                />
              </Field>
            )}
          </div>
        )}

        {canEdit && pending && declining && (
          <Field
            label="Why decline it?"
            hint={`${c.name} sees this, so keep it kind and clear.`}
          >
            <TextInput
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Personal travel isn't covered"
            />
          </Field>
        )}
      </div>
    </AdminModal>
  );
};

const Detail = ({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) => (
  <div className="flex items-start justify-between gap-4 border-b border-white/[0.05] px-4 py-3 text-sm last:border-b-0">
    <span className="shrink-0 text-neutral-500">{label}</span>
    <span className="min-w-0 text-right text-neutral-200">{children}</span>
  </div>
);
