import { isMine } from '@/lib/daywork/server';
import { meetingFactsFor } from '@/lib/meet/meetingTasks';
import { db } from '@/lib/mongodb/db-client';
import { isPersonalCompany } from '@/lib/workspace/personalSpace';
import {
  fail,
  getPublicUsers,
  ok,
  requireProjectPermission,
} from '@/lib/workspace/server';
import type { Task, WorkPoint } from '@/models/workspace';

/*
 * One task with its whole history, as the web's task dialog and the app's
 * task screen show it: the task, its work points and notes (others'
 * private ones left out), its project, the people on it or who logged on
 * it, and its meeting if it is one.
 *
 * The caller's own tasks open to change (`mine`). A teammate's opens to
 * read when the caller can read its project's tasks. Personal tasks and
 * tasks in no project stay their owner's alone.
 */
export async function taskView(taskId: string, userId: string) {
  const task: Task | null = await db.task.findFirst({ where: { id: taskId } });
  if (!task) return fail(404, 'Task not found.');
  const mine = isMine(task, userId);
  if (!mine) {
    if (!task.projectId || (await isPersonalCompany(task.companyId)))
      return fail(404, 'Task not found.');
    const { response: denied } = await requireProjectPermission(
      task.projectId,
      'tasks:read',
    );
    if (denied) return fail(403, "You can't see this project's tasks.");
  }

  const [points, project]: [WorkPoint[], any] = await Promise.all([
    db.workPoint.findMany({
      where: { taskId: task.id },
      orderBy: { at: 'asc' },
      take: 500,
    }),
    task.projectId
      ? db.project.findFirst({
          where: { id: task.projectId },
          select: {
            id: true,
            name: true,
            color: true,
            logo: true,
            companyId: true,
            goals: true,
          },
        })
      : null,
  ]);
  const visible = points.filter((p) => !p.isPrivate || p.userId === userId);
  const [people, meetings] = await Promise.all([
    getPublicUsers(
      [
        ...visible.map((p) => p.userId),
        task.ownerId,
        task.createdById,
        ...(task.assigneeIds ?? []),
        ...(task.completedByIds ?? []),
      ].filter((id): id is string => typeof id === 'string' && !!id),
    ),
    meetingFactsFor([task], userId),
  ]);
  return ok({
    task: meetings[task.id] ? { ...task, meeting: meetings[task.id] } : task,
    points: visible,
    mine,
    project: project
      ? {
          id: project.id,
          name: project.name,
          color: project.color ?? null,
          logo: project.logo ?? null,
          companyId: project.companyId,
          goals: (project.goals ?? []).map((g: any) => ({
            id: g.id,
            title: g.title,
            kind: g.kind ?? 'scheduled',
          })),
        }
      : null,
    people,
  });
}
