'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import {
  autoSendText,
  cleanRoles,
  daysText,
  dueOnFor,
  MAX_COURSE_DAYS,
  MAX_SEND_WORKING_DAY,
  ordinal,
  roleKey,
} from '@/lib/courses/meta';
import type { CourseSendsView } from '@/lib/courses/sends';
import type { CourseView } from '@/lib/courses/server';
import { formatDay } from '@/lib/onboarding/meta';
import { cn } from '@/lib/utils';
import { PortalSdk } from '@/utils/services/PortalSdk';

import {
  AdminButton,
  AdminModal,
  CheckBox,
  DateInput,
  EmptyState,
  Field,
  Icon,
  NativeSelect,
  Pill,
  SearchInput,
  Segmented,
  SkeletonRows,
  TextArea,
  TextInput,
  ToggleSwitch,
  UserAvatar,
} from '../shared/AdminUI';
import { errorText } from '../Workspace/shared';

type Stage = 'TRIAL' | 'HIRED';
type Person = CourseSendsView['people'][number];

const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const clamp = (value: string, max: number) =>
  Math.min(max, Math.max(1, Math.round(Number(value)) || 1));

/* -------------------------------- settings -------------------------------- */

/**
 * A course's sending settings: the day it goes out by itself, how long
 * people have for it, and the job roles it is for.
 */
const SettingsDialog = ({
  course,
  view,
  open,
  onOpenChange,
  onSaved,
}: {
  course: CourseView;
  view: CourseSendsView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (course: CourseView) => void;
}) => {
  const [auto, setAuto] = useState(!!course.autoSend);
  const [stage, setStage] = useState<Stage>(course.autoSend?.stage ?? 'TRIAL');
  const [workingDay, setWorkingDay] = useState(
    String(course.autoSend?.workingDay ?? 1),
  );
  const [days, setDays] = useState(String(course.durationDays));
  const [roles, setRoles] = useState<string[]>(course.roles);
  const [newRole, setNewRole] = useState('');
  const [saving, setSaving] = useState(false);

  // Start from what is saved each time it opens.
  useEffect(() => {
    if (!open) return;
    setAuto(!!course.autoSend);
    setStage(course.autoSend?.stage ?? 'TRIAL');
    setWorkingDay(String(course.autoSend?.workingDay ?? 1));
    setDays(String(course.durationDays));
    setRoles(course.roles);
    setNewRole('');
  }, [open, course]);

  const options = useMemo(
    () => cleanRoles([...(view?.roleOptions ?? []), ...roles]),
    [view, roles],
  );
  const has = (role: string) => roles.some((r) => roleKey(r) === roleKey(role));
  const toggle = (role: string) =>
    setRoles((all) =>
      has(role)
        ? all.filter((r) => roleKey(r) !== roleKey(role))
        : cleanRoles([...all, role]),
    );
  const addRole = () => {
    if (!newRole.trim()) return;
    setRoles((all) => cleanRoles([...all, newRole]));
    setNewRole('');
  };

  const dayCount = clamp(days, MAX_COURSE_DAYS);
  const sendDay = clamp(workingDay, MAX_SEND_WORKING_DAY);
  const today = view?.today;

  const save = async () => {
    setSaving(true);
    try {
      const res = await PortalSdk.patchData(`/api/courses/${course.id}`, {
        durationDays: dayCount,
        autoSend: auto ? { stage, workingDay: sendDay } : null,
        roles: cleanRoles(newRole.trim() ? [...roles, newRole] : roles),
      });
      onSaved(res.data.course);
      toast.success('Sending settings saved');
      onOpenChange(false);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminModal
      open={open}
      onOpenChange={onOpenChange}
      title="Sending settings"
      description={course.title}
      icon="tune"
      footer={
        <>
          <AdminButton
            tone="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </AdminButton>
          <AdminButton tone="primary" size="sm" loading={saving} onClick={save}>
            Save
          </AdminButton>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-3">
          <ToggleSwitch
            checked={auto}
            onChange={setAuto}
            label="Send it by itself"
            description={
              auto
                ? 'Everyone who reaches the day below gets it by email, once.'
                : 'Off: it only goes out when someone sends it.'
            }
          />
          {auto && (
            <div className="flex flex-wrap items-center gap-2 pl-1 text-sm text-neutral-300 auto-light:text-neutral-700">
              <span>On working day</span>
              <TextInput
                type="number"
                min={1}
                max={MAX_SEND_WORKING_DAY}
                value={workingDay}
                onChange={(e) => setWorkingDay(e.target.value)}
                className="w-20"
                aria-label="Working day"
              />
              <span>of</span>
              <div className="w-44">
                <NativeSelect
                  value={stage}
                  onChange={(e) => setStage(e.target.value as Stage)}
                  aria-label="Of their trial or of being hired"
                >
                  <option value="TRIAL">their trial</option>
                  <option value="HIRED">being hired</option>
                </NativeSelect>
              </div>
              <p className="w-full text-xs text-neutral-500">
                {stage === 'TRIAL'
                  ? `The ${ordinal(sendDay)} working day (Mon to Fri) counting from the first day of their trial.`
                  : `The ${ordinal(sendDay)} working day (Mon to Fri) counting from the day they are fully hired, or their joining date if that is later.`}{' '}
                It only goes out while the course is marked ready.
              </p>
            </div>
          )}
        </div>

        <Field
          label="Time to complete"
          hint={
            today
              ? `Counted in working days from the day it is sent. Sent today, it would be due ${formatDay(dueOnFor(today, dayCount))}${dayCount === 1 ? ' (the same day)' : ''}. The email says the due date.`
              : 'Counted in working days from the day it is sent. The email says the due date.'
          }
        >
          <div className="flex items-center gap-2 text-sm text-neutral-300 auto-light:text-neutral-700">
            <TextInput
              type="number"
              min={1}
              max={MAX_COURSE_DAYS}
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="w-20"
              aria-label="Working days to complete"
            />
            <span>{dayCount === 1 ? 'working day' : 'working days'}</span>
          </div>
        </Field>

        <Field
          label="For these job roles"
          hint={
            roles.length
              ? 'Sent by itself only to people in these roles. You can still send it to anyone by hand.'
              : 'No roles picked, so it is for everyone.'
          }
        >
          <div className="flex flex-wrap gap-1.5">
            {options.map((role) => (
              <button
                key={roleKey(role)}
                type="button"
                aria-pressed={has(role)}
                onClick={() => toggle(role)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors',
                  has(role)
                    ? 'border-white bg-white text-neutral-950 auto-light:border-neutral-900 auto-light:bg-neutral-900 auto-light:text-white'
                    : 'border-white/10 bg-white/[0.04] text-neutral-300 hover:border-white/25 auto-light:border-black/10 auto-light:bg-white auto-light:text-neutral-700 auto-light:hover:border-black/25',
                )}
              >
                {has(role) && <Icon name="check" className="text-[13px]" />}
                {role}
              </button>
            ))}
            {!options.length && (
              <p className="text-xs text-neutral-500">
                No job roles on people yet. Add one below.
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <TextInput
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                addRole();
              }}
              placeholder="Another role, as written on people (e.g. Video Editor)"
              className="h-9"
            />
            <AdminButton
              size="sm"
              icon="add"
              className="h-9"
              disabled={!newRole.trim()}
              onClick={addRole}
            >
              Add
            </AdminButton>
          </div>
        </Field>
      </div>
    </AdminModal>
  );
};

/* ---------------------------------- send ---------------------------------- */

const PersonRow = ({
  person,
  picked,
  limited,
  onToggle,
}: {
  person: Person;
  picked: boolean;
  /** The course is limited to some job roles. */
  limited: boolean;
  onToggle: () => void;
}) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={picked}
    disabled={!person.email}
    onClick={onToggle}
    className={cn(
      'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors disabled:opacity-50',
      picked
        ? 'bg-white/[0.07] auto-light:bg-black/[0.06]'
        : 'hover:bg-white/[0.04] auto-light:hover:bg-black/[0.04]',
    )}
  >
    <CheckBox checked={picked} size="sm" />
    <UserAvatar src={person.avatar} name={person.name} size={28} />
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm text-neutral-200 auto-light:text-neutral-800">
        {person.name}
      </span>
      <span className="block truncate text-[11px] text-neutral-500">
        {person.role || 'No job role set'}
        {!person.email ? ' · no email on file' : ''}
      </span>
    </span>
    {limited && !person.forTheirRole && (
      <Pill tone="neutral">Not in its roles</Pill>
    )}
    {person.completedAt ? (
      <Pill tone="positive" icon="check_circle">
        Completed
      </Pill>
    ) : (
      person.sentAt && <Pill tone="info">Sent {shortDay(person.sentAt)}</Pill>
    )}
  </button>
);

/** Sends a course to chosen people, and shows who already has it. */
const SendDialog = ({
  course,
  view,
  open,
  onOpenChange,
  onSent,
}: {
  course: CourseView;
  view: CourseSendsView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent: (view: CourseSendsView) => void;
}) => {
  const [tab, setTab] = useState<'send' | 'sent'>('send');
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [dueOn, setDueOn] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab('send');
    setPicked([]);
    setSearch('');
    setNote('');
  }, [open]);
  useEffect(() => {
    if (open && view) setDueOn(view.defaultDueOn);
    // Only when it opens or the course's time to complete changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, view?.defaultDueOn]);

  const people = view?.people ?? [];
  const limited = course.roles.length > 0;
  const shown = people.filter((p) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.role ?? '').toLowerCase().includes(q)
    );
  });
  const groups = [
    { title: 'In trial', list: shown.filter((p) => p.inTrial) },
    { title: 'Members', list: shown.filter((p) => !p.inTrial) },
  ].filter((g) => g.list.length);

  const toggle = (id: string) =>
    setPicked((all) =>
      all.includes(id) ? all.filter((x) => x !== id) : [...all, id],
    );
  const pick = (list: Person[]) =>
    setPicked(list.filter((p) => p.email).map((p) => p.userId));
  const notYet = (p: Person) => !p.sentAt && !p.completedAt;

  const send = async () => {
    setSending(true);
    try {
      const res = await PortalSdk.postData(`/api/courses/${course.id}/sends`, {
        userIds: picked,
        dueOn,
        note,
      });
      const results: Array<{ name: string; sent: boolean; error?: string }> =
        res.data.results;
      const failed = results.filter((r) => !r.sent);
      const count = results.length - failed.length;
      if (count)
        toast.success(
          `Sent to ${count} ${count === 1 ? 'person' : 'people'}, due ${formatDay(res.data.dueOn)}`,
        );
      failed.forEach((r) => toast.error(`${r.name}: ${r.error}`));
      onSent(res.data);
      setPicked([]);
      setNote('');
      if (count) setTab('sent');
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSending(false);
    }
  };

  const sends = view?.sends ?? [];
  const noLessons = course.lessons.length === 0;

  return (
    <AdminModal
      open={open}
      onOpenChange={onOpenChange}
      title="Send this course"
      description={course.title}
      icon="send"
      size="lg"
      footer={
        tab === 'send' ? (
          <>
            <AdminButton
              tone="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </AdminButton>
            <AdminButton
              tone="primary"
              size="sm"
              icon="send"
              loading={sending}
              disabled={!picked.length || !dueOn || noLessons}
              onClick={send}
            >
              {picked.length
                ? `Email ${picked.length} ${picked.length === 1 ? 'person' : 'people'}`
                : 'Pick who to send it to'}
            </AdminButton>
          </>
        ) : (
          <AdminButton
            tone="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Close
          </AdminButton>
        )
      }
    >
      <div className="flex flex-col gap-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'send', label: 'Send to people', icon: 'person_add' },
            {
              value: 'sent',
              label: 'Sent',
              icon: 'mark_email_read',
              count: sends.length,
            },
          ]}
          className="self-start"
        />

        {!view ? (
          <SkeletonRows rows={4} />
        ) : tab === 'send' ? (
          <>
            {noLessons && (
              <p className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-300 auto-light:text-amber-700">
                This course has no lessons yet. Write one before sending it.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Search people or roles…"
                className="min-w-[200px] flex-1"
              />
              <AdminButton
                size="sm"
                onClick={() => pick(people.filter((p) => p.inTrial))}
              >
                Everyone in trial
              </AdminButton>
              <AdminButton
                size="sm"
                onClick={() =>
                  pick(people.filter((p) => p.forTheirRole && notYet(p)))
                }
              >
                {limited ? 'Its roles, not sent yet' : 'Everyone not sent yet'}
              </AdminButton>
              {picked.length > 0 && (
                <AdminButton tone="ghost" size="sm" onClick={() => pick([])}>
                  Clear
                </AdminButton>
              )}
            </div>

            <div className="custom-scrollbar flex max-h-[300px] flex-col gap-3 overflow-y-auto rounded-xl border border-white/[0.07] p-2 auto-light:border-black/[0.08]">
              {groups.map((g) => (
                <div key={g.title} className="flex flex-col gap-0.5">
                  <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                    {g.title} · {g.list.length}
                  </p>
                  {g.list.map((p) => (
                    <PersonRow
                      key={p.userId}
                      person={p}
                      picked={picked.includes(p.userId)}
                      limited={limited}
                      onToggle={() => toggle(p.userId)}
                    />
                  ))}
                </div>
              ))}
              {!groups.length && (
                <p className="px-2 py-6 text-center text-sm text-neutral-500">
                  Nobody matches.
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-[200px_minmax(0,1fr)]">
              <Field
                label="Complete it by"
                hint={`${daysText(course.durationDays)} from today by this course's settings.`}
              >
                <DateInput
                  value={dueOn}
                  min={view.today}
                  onChange={(e) => setDueOn(e.target.value)}
                />
              </Field>
              <Field
                label="A note from you"
                hint="Optional. Shown in the email."
              >
                <TextArea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={1000}
                  placeholder="Why you are sending it, or what to look out for"
                  className="min-h-[64px]"
                />
              </Field>
            </div>
            <p className="text-xs text-neutral-500">
              Each person gets one email with what the course covers, its
              lessons, the due date and a button to open it. Replies come to
              you. For anyone in onboarding it is written on their timeline.
            </p>
          </>
        ) : sends.length ? (
          <ul className="flex flex-col divide-y divide-white/[0.06] auto-light:divide-black/[0.06]">
            {sends.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-neutral-200 auto-light:text-neutral-800">
                    {s.name}
                  </span>
                  <span className="block truncate text-[11px] text-neutral-500">
                    Sent {shortDay(s.sentAt)}{' '}
                    {s.how === 'SCHEDULE'
                      ? `by itself (${s.stage === 'HIRED' ? 'hired' : 'trial'})`
                      : s.sentBy
                        ? `by ${s.sentBy}`
                        : 'by hand'}{' '}
                    · due {formatDay(s.dueOn)}
                  </span>
                </span>
                {s.completedAt ? (
                  <Pill tone="positive" icon="check_circle">
                    Completed
                  </Pill>
                ) : (
                  <>
                    <span className="text-xs text-neutral-400">
                      {s.done} of {s.total} done
                    </span>
                    {s.overdue && (
                      <Pill tone="danger" icon="schedule">
                        Overdue
                      </Pill>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon="mark_email_unread"
            title="Not sent to anyone yet"
            description="People you send it to, and people who get it by itself, show here with how far they got."
          />
        )}
      </div>
    </AdminModal>
  );
};

/* ---------------------------------- strip --------------------------------- */

/**
 * The sending strip under a course's description: when it goes out, how
 * long people have, who it is for and who got it, with its settings and
 * the Send dialog.
 */
export const CourseSending = ({
  course,
  onSaved,
}: {
  course: CourseView;
  onSaved: (course: CourseView) => void;
}) => {
  const [view, setView] = useState<CourseSendsView | null>(null);
  const [dialog, setDialog] = useState<'settings' | 'send' | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await PortalSdk.getData(
        `/api/courses/${course.id}/sends`,
        null,
      );
      setView(res?.data ?? null);
    } catch (err) {
      toast.error(errorText(err));
    }
  }, [course.id]);
  // Again when a setting that changes the due date or the roles is saved.
  const rolesKey = course.roles.join('|');
  useEffect(() => {
    load();
  }, [load, course.durationDays, rolesKey]);

  const sends = view?.sends ?? [];
  const overdue = sends.filter((s) => s.overdue).length;
  const completed = sends.filter((s) => s.completedAt).length;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-neutral-900/60 px-3 py-2.5 auto-light:border-black/10 auto-light:bg-neutral-50">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        <Pill
          tone={course.autoSend ? 'info' : 'neutral'}
          icon={course.autoSend ? 'schedule_send' : 'cancel_schedule_send'}
        >
          {autoSendText(course.autoSend)}
        </Pill>
        <Pill icon="timer">{daysText(course.durationDays)} to complete</Pill>
        <Pill icon="badge">
          {course.roles.length
            ? course.roles.length <= 2
              ? course.roles.join(', ')
              : `${course.roles.length} job roles`
            : 'For everyone'}
        </Pill>
        {sends.length > 0 && (
          <Pill tone={overdue ? 'danger' : 'neutral'} icon="mark_email_read">
            Sent to {sends.length} · {completed} completed
            {overdue ? ` · ${overdue} overdue` : ''}
          </Pill>
        )}
      </div>
      <AdminButton size="sm" icon="tune" onClick={() => setDialog('settings')}>
        Settings
      </AdminButton>
      <AdminButton
        tone="primary"
        size="sm"
        icon="send"
        onClick={() => setDialog('send')}
      >
        Send
      </AdminButton>

      <SettingsDialog
        course={course}
        view={view}
        open={dialog === 'settings'}
        onOpenChange={(open) => setDialog(open ? 'settings' : null)}
        onSaved={onSaved}
      />
      <SendDialog
        course={course}
        view={view}
        open={dialog === 'send'}
        onOpenChange={(open) => setDialog(open ? 'send' : null)}
        onSent={setView}
      />
    </div>
  );
};
