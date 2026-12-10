import { taskView } from '@/lib/tasks/taskView';
import { fail, requireUser } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

type Params = { params: { taskId: string } };

/**
 * A task with its whole history, for the app's task screen. The caller's
 * own tasks open to change; a teammate's opens read only (`mine: false`)
 * when the caller can read its project's tasks (lib/tasks/taskView.ts).
 */
export async function GET(_request: Request, { params }: Params) {
  const { response, user } = await requireUser();
  if (response || !user)
    return response ?? fail(401, 'Authentication required.');
  return taskView(params.taskId, user.id);
}
