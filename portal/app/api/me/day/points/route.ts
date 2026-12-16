import type { TaskMove } from '@/lib/daywork/server';
import {
  addPoint,
  isDay,
  isMine,
  madeBeforeClosed,
  moveTask,
  TASK_MOVES,
  todayOf,
} from '@/lib/daywork/server';
import { db } from '@/lib/mongodb/db-client';
import { fail, ok, requireUser } from '@/lib/workspace/server';
import type { Task } from '@/models/workspace';

export const dynamic = 'force-dynamic';

/**
 * Logs a work point under one of the caller's tasks: `{taskId, text,
 * status?, date?, madeAt?}`. A status moves the task too; `madeAt` is when
 * the person made the change, for one sent late from a phone's queue.
 */
export async function POST(request: Request) {
  const { response, user } = await requireUser();
  if (response || !user)
    return response ?? fail(401, 'Authentication required.');
  const body = await request.json().catch(() => ({}));
  const task: Task | null =
    typeof body.taskId === 'string'
      ? await db.task.findFirst({ where: { id: body.taskId } })
      : null;
  if (!task) return fail(404, 'Task not found.');
  if (!isMine(task, user.id))
    return fail(403, 'Only your own tasks can be logged on here.');
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const date = isDay(body.date) ? body.date : await todayOf(user.id);
  if (TASK_MOVES.includes(body.status)) {
    // Made before the task was closed and only sent now (the phone was
    // offline): it does not open the task again.
    if (madeBeforeClosed(task, body.madeAt)) return ok({ task, stale: true });
    // The person's own change in the app: the only thing that opens a
    // closed task again.
    const moved = await moveTask(task, body.status as TaskMove, {
      userId: user.id,
      note: text,
      date,
      reopen: true,
    });
    return ok({ task: moved });
  }
  if (!text) return fail(400, 'Write what happened.');
  const point = await addPoint({ task, userId: user.id, date, text });
  return ok({ point, task });
}
