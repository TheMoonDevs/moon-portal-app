'use client';

import * as Dialog from '@radix-ui/react-dialog';
import dayjs from 'dayjs';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import { PortalSdk } from '@/utils/services/PortalSdk';

import { Icon, Pill, Spin, UserAvatar } from '../Admin/shared/AdminUI';
import { hasDetails, TaskDetails } from './DayLog/TaskInfo';
import type { DayMeeting, DayTask } from './DayLog/useDay';

/*
 * A task's full information in one dialog, opened by clicking a task on
 * My Worklogs, a project's tasks, or the team panel: its project, status,
 * days, who it is for, its goal, how to do it, its meeting, and every note
 * and update logged under it, newest first. The caller's own tasks can
 * take a new note here; a teammate's open read only.
 */

type ViewPoint = {
  id: string;
  userId: string;
  date: string;
  text?: string | null;
  status?: string | null;
  by: string;
  at: string;
};

type ViewPerson = { id: string; name?: string | null; avatar?: string | null };

type TaskView = {
  task: {
    id: string;
    title: string;
    description?: string | null;
    status: string;
    flag?: string | null;
    size?: string | null;
    forDate?: string | null;
    dueDate?: string | null;
    completedAt?: string | null;
    failedOn?: string | null;
    madeBy?: string | null;
    goalId?: string | null;
    ownerId?: string | null;
    createdById?: string | null;
    assigneeIds?: string[];
    completedByIds?: string[];
    createdAt?: string;
    meeting?: DayMeeting;
  };
  points: ViewPoint[];
  mine: boolean;
  project: {
    id: string;
    name: string;
    color: string | null;
    logo: string | null;
    goals: { id: string; title: string; kind: string }[];
  } | null;
  people: ViewPerson[];
};

const POINT_STATUS: Record<
  string,
  {
    label: string;
    tone: 'info' | 'positive' | 'warning' | 'danger' | 'neutral';
  }
> = {
  doing: { label: 'Doing', tone: 'info' },
  paused: { label: 'Paused', tone: 'neutral' },
  done: { label: 'Done', tone: 'positive' },
  not_done: { label: 'Not done', tone: 'neutral' },
  failed: { label: 'Failed', tone: 'danger' },
  blocked: { label: 'Blocked', tone: 'danger' },
  waiting: { label: 'Waiting', tone: 'warning' },
};

/** The task's state in words, with its tone. */
const stateOf = (task: TaskView['task']) => {
  if (task.status === 'DONE') return POINT_STATUS.done;
  if (task.status === 'ARCHIVED')
    return { label: 'Archived', tone: 'neutral' as const };
  if (task.status === 'IGNORED' || task.failedOn) return POINT_STATUS.failed;
  if (task.flag && POINT_STATUS[task.flag]) return POINT_STATUS[task.flag];
  if (task.status === 'IN_PROGRESS' || task.status === 'IN_REVIEW')
    return POINT_STATUS.doing;
  return { label: 'To do', tone: 'neutral' as const };
};

const dayText = (date?: string | null) => {
  if (!date) return '';
  const d = dayjs(date);
  const today = dayjs().startOf('day');
  const diff = d.startOf('day').diff(today, 'day');
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return d.format(d.year() === today.year() ? 'ddd D MMM' : 'ddd D MMM YYYY');
};

const Fact = ({
  icon,
  children,
  tone,
}: {
  icon: string;
  children: React.ReactNode;
  tone?: 'late';
}) => (
  <span
    className={cn(
      'inline-flex items-center gap-1',
      tone === 'late' && 'text-amber-300 auto-light:text-amber-700',
    )}
  >
    <Icon name={icon} className="text-[14px]" />
    {children}
  </span>
);

const ProjectMark = ({
  project,
}: {
  project: NonNullable<TaskView['project']>;
}) =>
  project.logo ? (
    <img
      src={project.logo}
      alt=""
      className="size-5 shrink-0 rounded-md object-cover"
    />
  ) : (
    <span
      style={{ backgroundColor: project.color ?? '#525252' }}
      className="flex size-5 shrink-0 items-center justify-center rounded-md text-[10px] font-bold text-white"
    >
      {project.name.charAt(0).toUpperCase()}
    </span>
  );

export const TaskDialog = ({
  taskId,
  onClose,
  onChanged,
}: {
  /** The task to show; null keeps the dialog shut. */
  taskId: string | null;
  onClose: () => void;
  /** After a note is added here, so the page behind can refresh. */
  onChanged?: () => void;
}) => {
  const [view, setView] = useState<TaskView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [allUpdates, setAllUpdates] = useState(false);

  const load = useCallback(async (id: string, quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const res = await PortalSdk.getData(`/api/tasks/${id}`, null);
      setView(res?.data ?? null);
    } catch (e: any) {
      setError(
        e?.error || e?.message || 'Could not open this task. Try again.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setView(null);
    setNote('');
    setAllUpdates(false);
    if (taskId) void load(taskId);
  }, [taskId, load]);

  const nameOf = useCallback(
    (id?: string | null) =>
      view?.people.find((p) => p.id === id)?.name || 'Someone',
    [view],
  );
  const personOf = (id: string) => view?.people.find((p) => p.id === id);

  // Newest first, grouped by day. Bare status changes fold away unless asked.
  const notes = useMemo(() => {
    const points = [...(view?.points ?? [])].reverse();
    const withText = points.filter((p) => p.text?.trim());
    const shown = allUpdates ? points : withText;
    const days = new Map<string, ViewPoint[]>();
    for (const p of shown) days.set(p.date, [...(days.get(p.date) ?? []), p]);
    return {
      days: Array.from(days.entries()),
      noteCount: withText.length,
      hidden: points.length - withText.length,
      total: points.length,
    };
  }, [view, allUpdates]);

  const addNote = async () => {
    const text = note.trim();
    if (!text || !view || saving) return;
    setSaving(true);
    try {
      await PortalSdk.postData('/api/me/day/points', {
        taskId: view.task.id,
        text,
        date: dayjs().format('YYYY-MM-DD'),
      });
      setNote('');
      await load(view.task.id, true);
      onChanged?.();
    } catch (e: any) {
      toast.error(e?.error || e?.message || 'Could not add the note.');
    } finally {
      setSaving(false);
    }
  };

  const task = view?.task;
  const state = task ? stateOf(task) : null;
  const goal =
    task?.goalId && view?.project
      ? view.project.goals.find((g) => g.id === task.goalId)
      : null;
  const forIds = task
    ? Array.from(
        new Set(
          [...(task.assigneeIds ?? []), task.ownerId].filter(
            (id): id is string => !!id,
          ),
        ),
      )
    : [];
  const today = dayjs().format('YYYY-MM-DD');
  const due = task?.dueDate ? String(task.dueDate).slice(0, 10) : null;
  const late = !!due && task?.status !== 'DONE' && due < today;
  const archived = task?.status === 'ARCHIVED';

  return (
    <Dialog.Root open={!!taskId} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1490] bg-black/50 backdrop-blur-[1px]" />
        <Dialog.Content
          aria-describedby={undefined}
          className="auto-theme fixed left-1/2 top-1/2 z-[1500] flex max-h-[min(88vh,820px)] w-[min(600px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-white/10 bg-neutral-950 text-neutral-200 shadow-2xl shadow-black/60 focus:outline-none auto-light:border-black/10 auto-light:bg-white auto-light:text-neutral-800 auto-light:shadow-black/10"
        >
          {/* Top: the project and the state, and a way out. */}
          <div className="flex items-center gap-2 border-b border-white/[0.07] px-4 py-3 auto-light:border-black/10">
            {view?.project ? (
              <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-neutral-300 auto-light:text-neutral-700">
                <ProjectMark project={view.project} />
                <span className="truncate">{view.project.name}</span>
              </span>
            ) : view ? (
              <span className="text-[13px] text-neutral-500">No project</span>
            ) : (
              <span className="text-[13px] text-neutral-500">Task</span>
            )}
            {state && (
              <Pill tone={state.tone} className="ml-1">
                {state.label}
              </Pill>
            )}
            {view && !view.mine && (
              <Pill tone="neutral" icon="visibility">
                View only
              </Pill>
            )}
            <Dialog.Close
              aria-label="Close"
              className="ml-auto flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-white/[0.06] hover:text-neutral-200 auto-light:hover:bg-black/[0.06] auto-light:hover:text-neutral-800"
            >
              <Icon name="close" className="text-[18px]" />
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
            {loading && !view && (
              <div className="flex items-center gap-2 py-10 text-sm text-neutral-500">
                <Spin /> Opening the task…
              </div>
            )}
            {error && !view && (
              <div className="py-8 text-sm text-neutral-400">
                <Dialog.Title className="sr-only">Task</Dialog.Title>
                <p>{error}</p>
                {taskId && (
                  <button
                    type="button"
                    onClick={() => void load(taskId)}
                    className="mt-3 rounded-lg border border-white/10 px-3 py-1.5 text-xs hover:bg-white/[0.06] auto-light:border-black/10 auto-light:hover:bg-black/[0.04]"
                  >
                    Try again
                  </button>
                )}
              </div>
            )}
            {!view && !error && (
              <Dialog.Title className="sr-only">Task</Dialog.Title>
            )}

            {task && view && (
              <>
                <Dialog.Title
                  className={cn(
                    'whitespace-pre-wrap break-words text-xl font-semibold leading-7 text-white auto-light:text-neutral-950',
                    task.status === 'DONE' &&
                      'text-neutral-400 line-through decoration-neutral-600 auto-light:text-neutral-500',
                  )}
                >
                  {task.title}
                </Dialog.Title>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-400 auto-light:text-neutral-500">
                  <Fact icon="event">
                    {task.forDate
                      ? `Planned for ${dayText(task.forDate)}`
                      : 'No day yet'}
                  </Fact>
                  {due && (
                    <Fact icon="flag" tone={late ? 'late' : undefined}>
                      Due {dayText(due)}
                    </Fact>
                  )}
                  {task.status === 'DONE' && task.completedAt && (
                    <Fact icon="check_circle">
                      Done {dayText(task.completedAt)}
                      {task.completedByIds?.length
                        ? ` by ${task.completedByIds.map(nameOf).join(', ')}`
                        : ''}
                    </Fact>
                  )}
                  {task.size === 'MAJOR' && <Fact icon="bolt">Major task</Fact>}
                  {task.madeBy === 'meet' ? (
                    <Fact icon="videocam">From a meeting</Fact>
                  ) : task.madeBy && task.madeBy !== 'person' ? (
                    <Fact icon="smart_toy">Made by Claude</Fact>
                  ) : null}
                  {task.createdAt && (
                    <Fact icon="schedule">Added {dayText(task.createdAt)}</Fact>
                  )}
                </div>

                {forIds.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                      For
                    </span>
                    {forIds.map((id) => {
                      const p = personOf(id);
                      return (
                        <span
                          key={id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] py-0.5 pl-0.5 pr-2.5 text-xs auto-light:border-black/[0.08] auto-light:bg-black/[0.02]"
                        >
                          <UserAvatar
                            src={p?.avatar}
                            name={p?.name}
                            size={20}
                          />
                          {p?.name || 'Someone'}
                        </span>
                      );
                    })}
                  </div>
                )}

                {goal && (
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-400/10 px-2.5 py-1 text-xs text-amber-200 auto-light:text-amber-800">
                    <Icon name="star" filled className="text-[14px]" />
                    {goal.kind === 'target' ? 'Counts toward' : 'Part of'}{' '}
                    <span className="font-semibold">{goal.title}</span>
                  </p>
                )}

                {hasDetails(task as unknown as DayTask) && (
                  <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.02] p-1 auto-light:border-black/[0.08] auto-light:bg-black/[0.015]">
                    <TaskDetails task={task as unknown as DayTask} />
                  </div>
                )}

                {/* The notes and updates under the task, newest first. */}
                <div className="mt-5 flex items-center gap-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                    Notes
                  </h3>
                  {notes.noteCount > 0 && (
                    <span className="text-[11px] tabular-nums text-neutral-500">
                      {notes.noteCount}
                    </span>
                  )}
                  {notes.hidden > 0 && (
                    <button
                      type="button"
                      onClick={() => setAllUpdates((v) => !v)}
                      className="ml-auto text-[11px] text-neutral-500 hover:text-neutral-200 auto-light:hover:text-neutral-800"
                    >
                      {allUpdates
                        ? 'Notes only'
                        : `Show status changes too (${notes.hidden})`}
                    </button>
                  )}
                </div>

                {view.mine && !archived && (
                  <div className="mt-2 flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2 focus-within:border-white/20 auto-light:border-black/10 auto-light:bg-black/[0.015] auto-light:focus-within:border-black/25">
                    <Icon
                      name="edit_note"
                      className="text-[18px] text-neutral-500"
                    />
                    <input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          void addNote();
                        }
                      }}
                      placeholder="Add a note on what happened"
                      className="min-w-0 flex-1 bg-transparent text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none auto-light:text-neutral-900 auto-light:placeholder:text-neutral-400"
                    />
                    {saving ? (
                      <Spin />
                    ) : (
                      note.trim() && (
                        <button
                          type="button"
                          onClick={() => void addNote()}
                          className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-medium hover:bg-white/15 auto-light:bg-black/[0.06] auto-light:hover:bg-black/10"
                        >
                          Add
                        </button>
                      )
                    )}
                  </div>
                )}

                {notes.days.length === 0 ? (
                  <p className="mt-3 text-sm text-neutral-500">
                    {notes.total
                      ? 'No notes yet, only status changes.'
                      : 'Nothing logged on this task yet.'}
                  </p>
                ) : (
                  <div className="mt-3 flex flex-col gap-4">
                    {notes.days.map(([date, points]) => (
                      <div key={date}>
                        <p className="mb-1.5 text-[11px] font-medium text-neutral-500">
                          {dayText(date)}
                        </p>
                        <ol className="flex flex-col gap-2.5">
                          {points.map((p) => {
                            const who = personOf(p.userId);
                            const meta = p.status
                              ? POINT_STATUS[p.status]
                              : null;
                            return (
                              <li
                                key={p.id}
                                className="flex items-start gap-2.5"
                              >
                                <UserAvatar
                                  src={who?.avatar}
                                  name={who?.name}
                                  size={24}
                                  className="mt-0.5"
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-neutral-500">
                                    <span className="font-medium text-neutral-300 auto-light:text-neutral-700">
                                      {who?.name || 'Someone'}
                                    </span>
                                    {p.by !== 'person' && (
                                      <span>
                                        via{' '}
                                        {p.by === 'claude' ? 'Claude' : p.by}
                                      </span>
                                    )}
                                    <span className="tabular-nums">
                                      {dayjs(p.at).format('h:mm A')}
                                    </span>
                                    {meta && (
                                      <Pill
                                        tone={meta.tone}
                                        className="py-0 text-[10px]"
                                      >
                                        {meta.label}
                                      </Pill>
                                    )}
                                  </p>
                                  {p.text?.trim() && (
                                    <p className="mt-0.5 whitespace-pre-wrap break-words text-[13px] leading-5 text-neutral-100 auto-light:text-neutral-900">
                                      {p.text}
                                    </p>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
