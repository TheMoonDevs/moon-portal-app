'use client';

import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { toast, Toaster } from 'sonner';

import { Bottombar } from '@/components/global/Bottombar';
import { ThemeToggle } from '@/components/global/ThemeToggle';
import type { CompanyRef, PolicyKind } from '@/lib/policies/info';
import type { Holiday, LeavePolicy, LeaveRule } from '@/lib/policies/leave';
import { longDate, weekdayName } from '@/lib/policies/leave';
import type { Principle, PrinciplesDoc } from '@/lib/policies/principles';
import type { LoadedPolicies } from '@/lib/policies/store';
import { cn } from '@/lib/utils';
import { TMD_PORTAL_API_KEY } from '@/utils/constants/appInfo';

import {
  btnGhost,
  btnPrimary,
  card,
  eyebrow,
  h1,
  input as INPUT,
  muted,
  page,
  wrap,
} from './ui';

/*
 * A company's admins edit its policies. Every company starts on the default
 * wording; saving here keeps the company's own copy, Reset to default goes
 * back to the shared one, and Hide takes a policy off the company's pages.
 */

type Policies = LoadedPolicies;

const SMALL_BTN =
  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium text-neutral-400 hover:bg-white/[0.06] hover:text-white disabled:opacity-30 auto-light:text-neutral-600 auto-light:hover:bg-black/[0.05] auto-light:hover:text-neutral-950';
const ADD_BTN =
  'mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-neutral-300 hover:text-white auto-light:text-neutral-700 auto-light:hover:text-neutral-950';

const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50) || 'principle';

function move<T>(list: T[], i: number, by: number) {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

async function call(
  company: CompanyRef,
  method: 'PUT' | 'DELETE',
  body?: object,
  kind?: PolicyKind,
): Promise<Policies> {
  const res = await fetch(
    `/api/policies/${company.slug}${kind ? `?kind=${kind}` : ''}`,
    {
      method,
      headers: {
        'Content-Type': 'application/json',
        tmd_portal_api_key: TMD_PORTAL_API_KEY ?? '',
      },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error ?? 'Could not save.');
  return json.policies as Policies;
}

const Field = ({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) => (
  <label className="block">
    <span className="text-[12px] font-medium text-neutral-300 auto-light:text-neutral-700">
      {label}
    </span>
    {hint ? (
      <span className="ml-2 text-[11px] text-neutral-500">{hint}</span>
    ) : null}
    <div className="mt-1">{children}</div>
  </label>
);

const Card = ({ children }: { children: ReactNode }) => (
  <div className={cn(card, 'p-4 sm:p-5')}>{children}</div>
);

const Rows = ({
  i,
  count,
  onMove,
  onRemove,
}: {
  i: number;
  count: number;
  onMove: (by: number) => void;
  onRemove: () => void;
}) => (
  <div className="flex items-center gap-0.5">
    <button
      type="button"
      className={SMALL_BTN}
      disabled={i === 0}
      onClick={() => onMove(-1)}
      aria-label="Move up"
    >
      <span className="material-symbols-outlined text-[16px]">
        arrow_upward
      </span>
    </button>
    <button
      type="button"
      className={SMALL_BTN}
      disabled={i === count - 1}
      onClick={() => onMove(1)}
      aria-label="Move down"
    >
      <span className="material-symbols-outlined text-[16px]">
        arrow_downward
      </span>
    </button>
    <button
      type="button"
      className={cn(SMALL_BTN, 'hover:text-red-600')}
      onClick={onRemove}
      aria-label="Remove"
    >
      <span className="material-symbols-outlined text-[16px]">delete</span>
    </button>
  </div>
);

/* --------------------------------- leave ---------------------------------- */

const LeaveForm = ({
  value,
  onChange,
}: {
  value: LeavePolicy;
  onChange: (v: LeavePolicy) => void;
}) => {
  const set = (patch: Partial<LeavePolicy>) => onChange({ ...value, ...patch });
  const setRule = (i: number, patch: Partial<LeaveRule>) =>
    set({
      rules: value.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)),
    });
  const setHoliday = (i: number, patch: Partial<Holiday>) =>
    set({
      holidays: value.holidays.map((h, j) =>
        j === i ? { ...h, ...patch } : h,
      ),
    });
  return (
    <div className="space-y-6">
      <Card>
        <Field label="In short" hint="Shown first">
          <textarea
            className={INPUT}
            rows={3}
            value={value.inShort}
            onChange={(e) => set({ inShort: e.target.value })}
          />
        </Field>
      </Card>

      <section>
        <h3 className="mb-2 text-[15px] font-semibold text-white auto-light:text-neutral-950">
          Rules
        </h3>
        <div className="space-y-3">
          {value.rules.map((r, i) => (
            <Card key={i}>
              <div className="flex items-start gap-3">
                <span className="mt-2 text-[12px] tabular-nums text-neutral-500">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="flex-1 space-y-2">
                  <input
                    className={cn(INPUT, 'font-medium')}
                    value={r.title}
                    placeholder="Rule"
                    onChange={(e) => setRule(i, { title: e.target.value })}
                  />
                  <textarea
                    className={INPUT}
                    rows={3}
                    value={r.body}
                    placeholder="What it means"
                    onChange={(e) => setRule(i, { body: e.target.value })}
                  />
                </div>
                <Rows
                  i={i}
                  count={value.rules.length}
                  onMove={(by) => set({ rules: move(value.rules, i, by) })}
                  onRemove={() =>
                    set({ rules: value.rules.filter((_, j) => j !== i) })
                  }
                />
              </div>
            </Card>
          ))}
        </div>
        <button
          type="button"
          className={ADD_BTN}
          onClick={() =>
            set({ rules: [...value.rules, { title: '', body: '' }] })
          }
        >
          <span className="material-symbols-outlined text-[18px]">add</span>
          Add a rule
        </button>
      </section>

      <Card>
        <Field label="Example" hint="Optional">
          <textarea
            className={INPUT}
            rows={3}
            value={value.example}
            onChange={(e) => set({ example: e.target.value })}
          />
        </Field>
      </Card>

      <section>
        <h3 className="mb-2 text-[15px] font-semibold text-white auto-light:text-neutral-950">
          Holidays
        </h3>
        <p className={cn('mb-3 text-[13px]', muted)}>
          Add, move or remove holidays any time; the page and calendar file
          follow at once. They are sorted by date when you save.
        </p>
        <Card>
          <div className="space-y-2">
            {value.holidays.map((h, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  className={cn(INPUT, 'w-[150px]')}
                  value={h.date}
                  onChange={(e) => setHoliday(i, { date: e.target.value })}
                />
                <span className="w-9 text-[12px] text-neutral-500">
                  {/^\d{4}-\d{2}-\d{2}$/.test(h.date)
                    ? weekdayName(h.date)
                    : ''}
                </span>
                <input
                  className={cn(INPUT, 'min-w-[10rem] flex-1')}
                  value={h.name}
                  placeholder="Holiday name"
                  onChange={(e) => setHoliday(i, { name: e.target.value })}
                />
                <label className="flex items-center gap-1.5 text-[12px] text-neutral-400 auto-light:text-neutral-600">
                  <input
                    type="checkbox"
                    checked={!!h.optional}
                    onChange={(e) =>
                      setHoliday(i, { optional: e.target.checked || undefined })
                    }
                  />
                  Optional
                </label>
                <button
                  type="button"
                  className={cn(SMALL_BTN, 'hover:text-red-600')}
                  aria-label={`Remove ${h.name || 'holiday'}`}
                  onClick={() =>
                    set({ holidays: value.holidays.filter((_, j) => j !== i) })
                  }
                >
                  <span className="material-symbols-outlined text-[16px]">
                    delete
                  </span>
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            className={ADD_BTN}
            onClick={() =>
              set({
                holidays: [...value.holidays, { date: '', name: '' }],
              })
            }
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            Add a holiday
          </button>
        </Card>
      </section>
    </div>
  );
};

/* ------------------------------- principles ------------------------------- */

const PrinciplesForm = ({
  value,
  onChange,
}: {
  value: PrinciplesDoc;
  onChange: (v: PrinciplesDoc) => void;
}) => {
  const [open, setOpen] = useState<number | null>(0);
  const set = (patch: Partial<PrinciplesDoc>) =>
    onChange({ ...value, ...patch });
  const setP = (i: number, patch: Partial<Principle>) =>
    set({
      principles: value.principles.map((p, j) =>
        j === i ? { ...p, ...patch } : p,
      ),
    });
  return (
    <div className="space-y-6">
      <Card>
        <div className="space-y-3">
          <Field label="Opening title">
            <input
              className={INPUT}
              value={value.intro.title}
              onChange={(e) =>
                set({ intro: { ...value.intro, title: e.target.value } })
              }
            />
          </Field>
          <Field label="Opening line">
            <textarea
              className={INPUT}
              rows={2}
              value={value.intro.body}
              onChange={(e) =>
                set({ intro: { ...value.intro, body: e.target.value } })
              }
            />
          </Field>
          <Field label="Dreams" hint="One per line">
            <textarea
              className={INPUT}
              rows={3}
              value={value.intro.dreams.join('\n')}
              onChange={(e) =>
                set({
                  intro: { ...value.intro, dreams: e.target.value.split('\n') },
                })
              }
            />
          </Field>
          <Field label="The how: title">
            <input
              className={INPUT}
              value={value.how.title}
              onChange={(e) =>
                set({ how: { ...value.how, title: e.target.value } })
              }
            />
          </Field>
          <Field label="The how: text">
            <textarea
              className={INPUT}
              rows={3}
              value={value.how.body}
              onChange={(e) =>
                set({ how: { ...value.how, body: e.target.value } })
              }
            />
          </Field>
        </div>
      </Card>

      <section>
        <h3 className="mb-2 text-[15px] font-semibold text-white auto-light:text-neutral-950">
          Principles
        </h3>
        <div className="space-y-3">
          {value.principles.map((p, i) => (
            <Card key={p.id}>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setOpen(open === i ? null : i)}
                  className="flex flex-1 items-center gap-3 text-left"
                  aria-expanded={open === i}
                >
                  <span className="text-[12px] tabular-nums text-neutral-500">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="flex-1 text-[15px] font-medium text-white auto-light:text-neutral-950">
                    {p.title || 'New principle'}
                  </span>
                  <span className="material-symbols-outlined text-[18px] opacity-50">
                    {open === i ? 'expand_less' : 'expand_more'}
                  </span>
                </button>
                <Rows
                  i={i}
                  count={value.principles.length}
                  onMove={(by) => {
                    set({ principles: move(value.principles, i, by) });
                    setOpen(null);
                  }}
                  onRemove={() =>
                    set({
                      principles: value.principles.filter((_, j) => j !== i),
                    })
                  }
                />
              </div>
              {open === i ? (
                <div className="mt-4 space-y-3">
                  <Field label="Title">
                    <input
                      className={INPUT}
                      value={p.title}
                      onChange={(e) => setP(i, { title: e.target.value })}
                    />
                  </Field>
                  <Field label="In short">
                    <input
                      className={INPUT}
                      value={p.short}
                      onChange={(e) => setP(i, { short: e.target.value })}
                    />
                  </Field>
                  <Field label="What it means">
                    <textarea
                      className={INPUT}
                      rows={3}
                      value={p.body}
                      onChange={(e) => setP(i, { body: e.target.value })}
                    />
                  </Field>
                  <Field
                    label="Words struck through"
                    hint="One per line, optional"
                  >
                    <textarea
                      className={INPUT}
                      rows={2}
                      value={(p.strike ?? []).join('\n')}
                      onChange={(e) =>
                        setP(i, { strike: e.target.value.split('\n') })
                      }
                    />
                  </Field>
                  <Field label="Looks like" hint="One per line">
                    <textarea
                      className={INPUT}
                      rows={3}
                      value={p.looksLike.join('\n')}
                      onChange={(e) =>
                        setP(i, { looksLike: e.target.value.split('\n') })
                      }
                    />
                  </Field>
                  <Field label="Not this" hint="One per line, optional">
                    <textarea
                      className={INPUT}
                      rows={2}
                      value={(p.notThis ?? []).join('\n')}
                      onChange={(e) =>
                        setP(i, { notThis: e.target.value.split('\n') })
                      }
                    />
                  </Field>
                  <Field label="Ask yourself">
                    <input
                      className={INPUT}
                      value={p.ask}
                      onChange={(e) => setP(i, { ask: e.target.value })}
                    />
                  </Field>
                </div>
              ) : null}
            </Card>
          ))}
        </div>
        <button
          type="button"
          className={ADD_BTN}
          onClick={() => {
            const taken = new Set(value.principles.map((p) => p.id));
            let id = `principle-${value.principles.length + 1}`;
            while (taken.has(id)) id = `${id}-x`;
            set({
              principles: [
                ...value.principles,
                { id, title: '', short: '', body: '', looksLike: [], ask: '' },
              ],
            });
            setOpen(value.principles.length);
          }}
        >
          <span className="material-symbols-outlined text-[18px]">add</span>
          Add a principle
        </button>
      </section>

      <Card>
        <Field label="Closing line">
          <input
            className={INPUT}
            value={value.closing}
            onChange={(e) => set({ closing: e.target.value })}
          />
        </Field>
      </Card>
    </div>
  );
};

/** Cleans what the forms hold into what the server takes. */
function tidy(kind: PolicyKind, v: LeavePolicy | PrinciplesDoc) {
  if (kind === 'leave') {
    const l = v as LeavePolicy;
    return {
      ...l,
      rules: l.rules.filter((r) => r.title.trim()),
      holidays: l.holidays
        .filter((h) => h.date && h.name.trim())
        .map((h) => (h.optional ? h : { date: h.date, name: h.name })),
    };
  }
  const p = v as PrinciplesDoc;
  const used = new Set<string>();
  return {
    ...p,
    intro: { ...p.intro, dreams: lines(p.intro.dreams.join('\n')) },
    principles: p.principles
      .filter((x) => x.title.trim())
      .map((x) => {
        // New principles get an id from their title the first time.
        let id = /^principle-\d+/.test(x.id) ? slug(x.title) : x.id;
        while (used.has(id)) id = `${id}-2`;
        used.add(id);
        const strike = lines((x.strike ?? []).join('\n'));
        const notThis = lines((x.notThis ?? []).join('\n'));
        return {
          ...x,
          id,
          looksLike: lines(x.looksLike.join('\n')),
          strike: strike.length ? strike : undefined,
          notThis: notThis.length ? notThis : undefined,
        };
      }),
  };
}

export const PolicyEditor = ({
  company,
  initial,
  start,
}: {
  company: CompanyRef;
  initial: Policies;
  start: PolicyKind;
}) => {
  const [policies, setPolicies] = useState(initial);
  const [kind, setKind] = useState<PolicyKind>(start);
  const [draft, setDraft] = useState({
    leave: initial.leave.content,
    principles: initial.principles.content,
  });
  const [dirty, setDirty] = useState({ leave: false, principles: false });
  const [busy, setBusy] = useState(false);
  const shown = policies[kind];
  const base = `/policies/${company.slug}`;

  const run = async (work: () => Promise<Policies>, done: string) => {
    setBusy(true);
    try {
      const next = await work();
      setPolicies(next);
      setDraft((d) => ({ ...d, [kind]: next[kind].content }));
      setDirty((d) => ({ ...d, [kind]: false }));
      toast.success(done);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const tabs: { k: PolicyKind; label: string }[] = [
    { k: 'leave', label: 'Holiday & leave' },
    { k: 'principles', label: 'Core principles' },
  ];

  const saveBtn = (
    <button
      type="button"
      disabled={busy || !dirty[kind]}
      onClick={() =>
        void run(
          () =>
            call(company, 'PUT', {
              kind,
              content: tidy(kind, draft[kind]),
            }),
          'Saved',
        )
      }
      className={cn(btnPrimary, 'disabled:opacity-40')}
    >
      {busy ? 'Saving…' : 'Save'}
    </button>
  );

  return (
    <>
      <div className="md:pl-16">
        <div className={page}>
          <Toaster position="top-center" />
          <div className={cn(wrap, 'flex max-w-3xl flex-col gap-4')}>
            <header className="flex flex-wrap items-end gap-x-4 gap-y-3">
              <div className="mr-auto flex min-w-0 flex-col gap-1">
                <span className={eyebrow}>
                  <Link
                    href={base}
                    className="flex items-center gap-1 hover:text-neutral-300 auto-light:hover:text-neutral-800"
                  >
                    <span className="material-symbols-outlined text-[14px]">
                      arrow_back
                    </span>
                    Company policies
                  </Link>
                  <ThemeToggle />
                </span>
                <h1 className={h1}>Edit policies</h1>
                <p className={cn('text-[13px]', muted)}>
                  {company.name} · only its admins can change these
                </p>
              </div>
              <Link
                href={`${base}/${kind === 'leave' ? 'leave' : 'principles'}`}
                className={btnGhost}
              >
                <span className="material-symbols-outlined text-[16px]">
                  visibility
                </span>
                View the page
              </Link>
            </header>

            <div className="sticky top-0 z-20 -mx-4 flex flex-wrap items-center gap-2 bg-neutral-950/90 px-4 py-2 backdrop-blur auto-light:bg-neutral-50/90 md:-mx-8 md:px-8">
              <div className="flex h-9 items-center gap-0.5 rounded-full bg-white/[0.04] p-1 ring-1 ring-inset ring-white/[0.06] auto-light:bg-black/[0.035] auto-light:ring-black/[0.05]">
                {tabs.map((t) => (
                  <button
                    key={t.k}
                    type="button"
                    onClick={() => setKind(t.k)}
                    className={cn(
                      'flex h-7 items-center rounded-full px-3 text-xs font-medium transition-colors',
                      kind === t.k
                        ? 'bg-white text-neutral-950 shadow-sm auto-light:bg-neutral-900 auto-light:text-white'
                        : 'text-neutral-400 hover:text-white auto-light:text-neutral-600 auto-light:hover:text-neutral-950',
                    )}
                  >
                    {t.label}
                    {dirty[t.k] ? ' •' : ''}
                  </button>
                ))}
              </div>
              <span className="flex-1" />
              {dirty[kind] ? (
                <button
                  type="button"
                  disabled={busy}
                  className={SMALL_BTN}
                  onClick={() => {
                    setDraft((d) => ({ ...d, [kind]: policies[kind].content }));
                    setDirty((d) => ({ ...d, [kind]: false }));
                  }}
                >
                  Undo changes
                </button>
              ) : null}
              {saveBtn}
            </div>

            <div className={cn(card, 'flex flex-wrap items-center gap-3 p-4')}>
              <div className="min-w-0 flex-1 text-[13px]">
                <p className="font-medium text-white auto-light:text-neutral-950">
                  {shown.edited
                    ? 'Your company’s own wording'
                    : 'Using the default wording'}
                </p>
                <p className={muted}>
                  {shown.edited
                    ? `Last changed ${longDate(shown.updated)}. Reset goes back to the default every company starts with.`
                    : 'Every company starts with it. Save a change to keep your own copy.'}
                </p>
              </div>
              <label className="flex items-center gap-2 text-[13px] font-medium text-neutral-200 auto-light:text-neutral-800">
                <input
                  type="checkbox"
                  checked={!shown.hidden}
                  disabled={busy}
                  onChange={(e) =>
                    void run(
                      () =>
                        call(company, 'PUT', {
                          kind,
                          hidden: !e.target.checked,
                        }),
                      e.target.checked ? 'Shown on your policies' : 'Hidden',
                    )
                  }
                />
                Shown
              </label>
              {shown.edited ? (
                <button
                  type="button"
                  disabled={busy}
                  className={SMALL_BTN}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Go back to the default wording? Your company’s own copy of this policy will be removed.',
                      )
                    )
                      void run(
                        () => call(company, 'DELETE', undefined, kind),
                        'Back to the default',
                      );
                  }}
                >
                  <span className="material-symbols-outlined text-[16px]">
                    restart_alt
                  </span>
                  Reset to default
                </button>
              ) : null}
            </div>

            {kind === 'leave' ? (
              <LeaveForm
                value={draft.leave}
                onChange={(v) => {
                  setDraft((d) => ({ ...d, leave: v }));
                  setDirty((d) => ({ ...d, leave: true }));
                }}
              />
            ) : (
              <PrinciplesForm
                value={draft.principles}
                onChange={(v) => {
                  setDraft((d) => ({ ...d, principles: v }));
                  setDirty((d) => ({ ...d, principles: true }));
                }}
              />
            )}
          </div>
        </div>
      </div>
      <Bottombar visible={true} />
    </>
  );
};
