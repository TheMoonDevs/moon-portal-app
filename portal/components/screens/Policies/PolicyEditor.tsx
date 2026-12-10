'use client';

import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { toast, Toaster } from 'sonner';

import type { CompanyRef, PolicyKind } from '@/lib/policies/info';
import type { Holiday, LeavePolicy, LeaveRule } from '@/lib/policies/leave';
import { longDate, weekdayName } from '@/lib/policies/leave';
import type { Principle, PrinciplesDoc } from '@/lib/policies/principles';
import type { LoadedPolicies } from '@/lib/policies/store';
import { cn } from '@/lib/utils';
import { TMD_PORTAL_API_KEY } from '@/utils/constants/appInfo';

import { policyMono, policySans } from './fonts';

/*
 * Owners edit their company's policies. Every company starts on the default
 * wording; saving here keeps the company's own copy, Reset to default goes
 * back to the shared one, and Hide takes a policy off the company's pages.
 */

type Policies = LoadedPolicies;

const INPUT =
  'w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-[14px] outline-none focus:border-[#d4513a] focus:ring-2 focus:ring-[#d4513a]/15 dark:border-white/15 dark:bg-white/[.04]';
const SMALL_BTN =
  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold text-black/60 hover:bg-black/[.06] disabled:opacity-30 dark:text-white/60 dark:hover:bg-white/[.08]';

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
    <span className="text-[12px] font-semibold text-black/60 dark:text-white/60">
      {label}
    </span>
    {hint ? (
      <span className="ml-2 text-[11px] text-black/40 dark:text-white/40">
        {hint}
      </span>
    ) : null}
    <div className="mt-1">{children}</div>
  </label>
);

const Card = ({ children }: { children: ReactNode }) => (
  <div className="rounded-2xl bg-white p-4 ring-1 ring-black/[.06] dark:bg-white/[.04] dark:ring-white/10 sm:p-5">
    {children}
  </div>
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
        <Field label="In short" hint="Shown first, in big type">
          <textarea
            className={INPUT}
            rows={3}
            value={value.inShort}
            onChange={(e) => set({ inShort: e.target.value })}
          />
        </Field>
      </Card>

      <section>
        <h3 className="mb-2 text-[15px] font-bold">Rules</h3>
        <div className="space-y-3">
          {value.rules.map((r, i) => (
            <Card key={i}>
              <div className="flex items-start gap-3">
                <span className="mt-2 font-[family-name:var(--pol-mono)] text-[12px] text-[#d4513a]">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="flex-1 space-y-2">
                  <input
                    className={cn(INPUT, 'font-semibold')}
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
          className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-[#b4432e]"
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
        <h3 className="mb-2 text-[15px] font-bold">Holidays</h3>
        <p className="mb-3 text-[13px] text-black/55 dark:text-white/55">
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
                <span className="w-9 text-[12px] text-black/45 dark:text-white/45">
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
                <label className="flex items-center gap-1.5 text-[12px] text-black/60 dark:text-white/60">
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
            className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-[#b4432e]"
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
        <h3 className="mb-2 text-[15px] font-bold">Principles</h3>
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
                  <span className="font-[family-name:var(--pol-mono)] text-[12px] text-[#d4513a]">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="flex-1 text-[15px] font-semibold">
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
          className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-[#b4432e]"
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

  return (
    <div
      className={cn(
        policySans.variable,
        policyMono.variable,
        'min-h-dvh bg-[#f7f4ee] pb-28 font-[family-name:var(--pol-sans)] text-[#1b1820] dark:bg-[#0d0c10] dark:text-[#ece8f1]',
      )}
    >
      <Toaster position="top-center" />
      <header className="sticky top-0 z-20 border-b border-black/[.06] bg-[#f7f4ee]/90 backdrop-blur dark:border-white/[.07] dark:bg-[#0d0c10]/90">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <Link
            href={base}
            className="grid size-9 place-items-center rounded-full hover:bg-black/[.06] dark:hover:bg-white/[.08]"
            aria-label="Back to the policies"
          >
            <span className="material-symbols-outlined">arrow_back</span>
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-extrabold">Edit policies</p>
            <p className="truncate text-[12px] text-black/50 dark:text-white/50">
              {company.name} · only owners see this
            </p>
          </div>
          <div className="flex rounded-full bg-black/[.05] p-1 dark:bg-white/[.07]">
            {tabs.map((t) => (
              <button
                key={t.k}
                type="button"
                onClick={() => setKind(t.k)}
                className={cn(
                  'rounded-full px-3 py-1.5 text-[12px] font-semibold text-black/55 dark:text-white/55',
                  kind === t.k &&
                    'bg-white text-black shadow-sm dark:bg-white/15 dark:text-white',
                )}
              >
                {t.label}
                {dirty[t.k] ? ' •' : ''}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pt-6">
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-black/[.06] dark:bg-white/[.04] dark:ring-white/10">
          <div className="min-w-0 flex-1 text-[13px]">
            <p className="font-semibold">
              {shown.edited
                ? 'Your company’s own wording'
                : 'Using the default wording'}
            </p>
            <p className="text-black/50 dark:text-white/50">
              {shown.edited
                ? `Last changed ${longDate(shown.updated)}. Reset goes back to the default every company starts with.`
                : 'Every company starts with it. Save a change to keep your own copy.'}
            </p>
          </div>
          <label className="flex items-center gap-2 text-[13px] font-semibold">
            <input
              type="checkbox"
              checked={!shown.hidden}
              disabled={busy}
              onChange={(e) =>
                void run(
                  () =>
                    call(company, 'PUT', { kind, hidden: !e.target.checked }),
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
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-black/[.06] bg-[#f7f4ee]/95 backdrop-blur dark:border-white/[.07] dark:bg-[#0d0c10]/95">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <Link
            href={`${base}/${kind === 'leave' ? 'leave' : 'principles'}`}
            className="text-[13px] font-semibold text-black/60 hover:underline dark:text-white/60"
          >
            View the page
          </Link>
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
            className="rounded-full bg-[#1b1820] px-5 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40 dark:bg-white dark:text-[#15121b]"
          >
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
};
