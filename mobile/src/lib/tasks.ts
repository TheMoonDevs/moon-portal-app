import { type UseMutationResult, useMutation } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';

import { todayKey } from './dates';
import { holdWorkReads, type LogPointInput, MUTATIONS, queryClient, type TaskChangeInput } from './query';
import type { Day, MyTasks, PointStatus, Task, TaskMove, TaskStatus } from './types';

/** How a task stands, in words. */
export function statusLabel(task: Pick<Task, 'status' | 'flag'>) {
  if (task.flag === 'blocked') return 'Blocked';
  if (task.flag === 'waiting') return 'Waiting';
  if (task.flag === 'paused') return 'Paused';
  return STATUS_LABEL[task.status] ?? task.status;
}

export const STATUS_LABEL: Record<TaskStatus, string> = {
  TODO: 'To do',
  IN_PROGRESS: 'Doing',
  IN_REVIEW: 'In review',
  DONE: 'Done',
  IGNORED: 'Let go',
  ARCHIVED: 'Archived',
};

/** The statuses a work point can set, in the order the log sheet shows. */
export const POINT_STATUSES: { value: PointStatus; label: string }[] = [
  { value: 'doing', label: 'Doing' },
  { value: 'paused', label: 'Pause' },
  { value: 'waiting', label: 'Wait' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'done', label: 'Done' },
  { value: 'failed', label: 'Failed' },
];

export const POINT_LABEL: Record<string, string> = {
  doing: 'Doing',
  paused: 'Paused',
  done: 'Done',
  not_done: 'Not done',
  failed: 'Failed',
  blocked: 'Blocked',
  waiting: 'Waiting',
  archived: 'Archived',
};

export const isOpen = (t: Pick<Task, 'status'>) =>
  t.status === 'TODO' || t.status === 'IN_PROGRESS' || t.status === 'IN_REVIEW';

/** The status a move gives a task, for showing it at once. */
function statusAfter(task: Task, move: TaskMove): Partial<Task> {
  switch (move) {
    case 'done':
      return { status: 'DONE', flag: null };
    case 'todo':
      return { status: 'TODO', flag: null };
    case 'paused':
      return { status: 'TODO', flag: 'paused' };
    case 'archived':
      return { status: 'ARCHIVED', flag: null };
    case 'not_done':
      return { flag: null };
    case 'failed':
      return { status: 'IGNORED', flag: null, failedOn: todayKey() };
    case 'blocked':
    case 'waiting':
      return { status: task.status === 'IN_REVIEW' ? 'IN_REVIEW' : 'IN_PROGRESS', flag: move };
    default:
      return { status: task.status === 'IN_REVIEW' ? 'IN_REVIEW' : 'IN_PROGRESS', flag: null };
  }
}

/**
 * Shows a task's new status in every cached list before the portal answers.
 *
 * Other answers are cached under the same keys (the Work tab's teams sit
 * under ['day', date, 'teams', ...] and have no `tasks`), so only lists that
 * really hold tasks are touched. A throw here would stop the change from
 * being sent at all.
 */
function patchCachedTask(taskId: string, patch: (t: Task) => Partial<Task>) {
  const apply = (t: Task) => (t.id === taskId ? { ...t, ...patch(t) } : t);
  const patchList = <T extends { tasks?: Task[] }>(d: T | undefined) =>
    d && Array.isArray(d.tasks) ? { ...d, tasks: d.tasks.map(apply) } : d;
  try {
    queryClient.setQueriesData<Day>({ queryKey: ['day'] }, patchList);
    queryClient.setQueriesData<MyTasks>({ queryKey: ['tasks'] }, patchList);
    queryClient.setQueriesData<{ task: Task }>({ queryKey: ['task', taskId] }, (d) =>
      d?.task ? { ...d, task: apply(d.task) } : d,
    );
  } catch {
    // Showing it early is a nicety; the change still goes to the portal.
  }
}

/**
 * Logs work on a task. Offline, it waits on the phone and is sent when the
 * network is back (lib/query.ts).
 */
export function useLogPoint() {
  return stamped(useMutation<unknown, Error, LogPointInput>({
    mutationKey: MUTATIONS.logPoint,
    onMutate: async (input) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => null);
      const move = input.status;
      if (!move) return;
      await holdWorkReads();
      patchCachedTask(input.taskId, (t) => statusAfter(t, move));
    },
  }));
}

/** Changes a task: its title, day or status. Waits offline like logging. */
export function useChangeTask() {
  return stamped(useMutation<unknown, Error, TaskChangeInput>({
    mutationKey: MUTATIONS.changeTask,
    onMutate: async (input) => {
      await holdWorkReads();
      const { status, title, forDate, place } = input;
      patchCachedTask(input.taskId, (t) => ({
        ...(status && statusAfter(t, status)),
        ...(title !== undefined && { title }),
        ...(forDate !== undefined && { forDate }),
        ...(place && 'projectId' in place && { projectId: place.projectId }),
      }));
    },
  }));
}

/**
 * Stamps each change with when the person made it, before it can wait in
 * the offline queue: the portal then knows a late "doing" was made before
 * the task was closed, and does not open it again.
 */
function stamped<T extends { madeAt?: string }>(
  mutation: UseMutationResult<unknown, Error, T>,
): UseMutationResult<unknown, Error, T> {
  const stamp = (input: T): T => ({ ...input, madeAt: input.madeAt ?? new Date().toISOString() });
  return {
    ...mutation,
    mutate: (input: T, options?: Parameters<typeof mutation.mutate>[1]) =>
      mutation.mutate(stamp(input), options),
    mutateAsync: (input: T, options?: Parameters<typeof mutation.mutateAsync>[1]) =>
      mutation.mutateAsync(stamp(input), options),
  } as UseMutationResult<unknown, Error, T>;
}
