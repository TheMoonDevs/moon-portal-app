import type { TaskMove } from '@/lib/daywork/server';
import {
  deleteTask,
  isDay,
  isMine,
  madeBeforeClosed,
  moveTask,
  placeByWords,
  placeFields,
  readPlace,
  TASK_MOVES,
} from '@/lib/daywork/server';
import { db } from '@/lib/mongodb/db-client';
import { syncTaskPoints } from '@/lib/progress/server';
import { linkCandidates } from '@/lib/worklogs/linker';
import { attachToRun, releaseRun } from '@/lib/workspace/goalRuns';
import { isPrivateTask } from '@/lib/workspace/personalSpace';
import { fail, goalLink, ok, requireUser } from '@/lib/workspace/server';
import type { Task } from '@/models/workspace';

export const dynamic = 'force-dynamic';

type Params = { params: { taskId: string } };

async function ownTask(taskId: string) {
  const { response, user } = await requireUser();
  if (response || !user)
    return { response: response ?? fail(401, 'Authentication required.') };
  const task: Task | null = await db.task.findFirst({ where: { id: taskId } });
  if (!task) return { response: fail(404, 'Task not found.') };
  if (!isMine(task, user.id))
    return {
      response: fail(403, 'Only tasks on your own day can be changed here.'),
    };
  return { user, task };
}

/**
 * Links a task to one of its project's goals (`{goalId, goalPartId?,
 * runOn?}`), or unlinks it (`null`). Linked to a scheduled goal, it takes
 * the run it stands for (or the run on `runOn`) instead of the task the
 * goal made for it.
 */
async function linkGoal(
  task: Task,
  goal: unknown,
): Promise<{ task: Task } | { error: string }> {
  const want = (goal ?? null) as {
    goalId?: unknown;
    goalPartId?: unknown;
    runOn?: unknown;
  } | null;
  if (want && typeof want !== 'object') return { error: 'Unknown goal.' };
  let link = {
    goalId: null as string | null,
    goalPartId: null as string | null,
  };
  if (want?.goalId) {
    const project = task.projectId
      ? await db.project.findFirst({ where: { id: task.projectId } })
      : null;
    link = goalLink(project, want);
    if (!link.goalId)
      return { error: "That goal is not in this task's project." };
  }
  const runOn =
    typeof want?.runOn === 'string' && isDay(want.runOn) ? want.runOn : null;
  const same =
    link.goalId === (task.goalId ?? null) &&
    link.goalPartId === (task.goalPartId ?? null);
  let updated = same ? task : await releaseRun(task);
  if (!same)
    updated = await db.task.update({
      where: { id: task.id },
      data: { ...link, goalChecked: true, updatedAt: new Date().toISOString() },
    });
  if (link.goalId && (!same || runOn))
    updated = await attachToRun(updated, { runOn, ahead: true });
  return { task: updated };
}

/**
 * Changes a task on the caller's day: `{title?, status?, note?, place?,
 * forDate?, goal?, madeAt?}`. A new title places it again from its words unless a person
 * picked its place.
 */
export async function PATCH(request: Request, { params }: Params) {
  const { response, user, task } = await ownTask(params.taskId);
  if (response || !user || !task) return response;
  const body = await request.json().catch(() => ({}));

  const data: Partial<Task> = {};
  if (typeof body.title === 'string')
    data.title = body.title.trim().slice(0, 200);
  if ('forDate' in body) {
    if (body.forDate !== null && !isDay(body.forDate))
      return fail(400, 'Use YYYY-MM-DD for the date.');
    data.forDate = body.forDate;
  }
  const candidates =
    body.place || data.title !== undefined ? await linkCandidates(user) : null;
  const place = readPlace(body.place);
  if (place && candidates) {
    const fields = placeFields(place, candidates);
    if (!fields) return fail(400, 'You are not on that project.');
    Object.assign(data, fields);
    // Put in their PERSONAL, it is theirs alone.
    if ('personal' in place) data.assigneeIds = [user.id];
  }
  let updated = task;
  if (Object.keys(data).length) {
    updated = await db.task.update({
      where: { id: task.id },
      data: { ...data, updatedAt: new Date().toISOString() },
    });
    if (data.title !== undefined && !place && candidates)
      [updated] = await placeByWords([updated], candidates);
    // Its points follow it to its new project.
    if (
      updated.projectId !== task.projectId ||
      updated.companyId !== task.companyId
    ) {
      await syncTaskPoints(updated.projectId ? updated : null, updated.id);
      await db.workPoint.updateMany({
        where: { taskId: task.id },
        data: {
          isPrivate: await isPrivateTask(updated),
        },
      });
    }
  }
  // Moved to another project without a goal named: its old goal stays
  // behind.
  const goal =
    'goal' in body
      ? body.goal
      : updated.goalId && updated.projectId !== task.projectId
        ? null
        : undefined;
  if (goal !== undefined) {
    const linked = await linkGoal(updated, goal);
    if ('error' in linked) return fail(400, linked.error);
    updated = linked.task;
  }
  // A status made before the task was closed and only sent now (the phone
  // was offline) does not open it again; the person's own change does.
  if (TASK_MOVES.includes(body.status) && !madeBeforeClosed(task, body.madeAt))
    updated = await moveTask(updated, body.status as TaskMove, {
      userId: user.id,
      note: typeof body.note === 'string' ? body.note : undefined,
      reopen: true,
    });
  return ok({ task: updated });
}

/**
 * Takes a task off the day for good: only one with nothing logged on it
 * yet, e.g. a line just written by mistake. Anything else is archived.
 */
export async function DELETE(_request: Request, { params }: Params) {
  const { response, user, task } = await ownTask(params.taskId);
  if (response || !user || !task) return response;
  if (task.ownerId !== user.id)
    return fail(403, 'Only tasks you wrote can be taken out. Archive it.');
  const logged = await db.workPoint.count({ where: { taskId: task.id } });
  if (logged || task.status !== 'TODO')
    return fail(409, 'This task has work on it. Archive it instead.');
  await deleteTask(task);
  return ok({ task });
}
