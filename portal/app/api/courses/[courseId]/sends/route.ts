import { courseSendsView, sendCourseToPeople } from '@/lib/courses/sends';
import { originOf } from '@/lib/mcp/tokens';
import { db } from '@/lib/mongodb/db-client';
import { onboardingFailure } from '@/lib/onboarding/http';
import { OnboardingError, requireInCompany } from '@/lib/onboarding/server';
import { getSessionUser, type SessionUser } from '@/lib/permissions/server';
import { fail, ok } from '@/lib/workspace/server';
import type { Course } from '@/models/onboarding';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

type Params = { params: { courseId: string } };

async function load(actor: SessionUser, courseId: string) {
  const course: Course | null = await db.course.findFirst({
    where: { id: courseId },
  });
  if (!course) throw new OnboardingError(404, 'Course not found.');
  await requireInCompany(actor, course.companyId, 'courses:edit');
  return course;
}

/**
 * Who a course went to and how far each got, who it can be sent to, and
 * the job roles its settings can pick from.
 */
export async function GET(_: Request, { params }: Params) {
  const actor = await getSessionUser();
  if (!actor) return fail(401, 'Authentication required.');
  try {
    const course = await load(actor, params.courseId);
    return ok(await courseSendsView(course));
  } catch (e) {
    return onboardingFailure(e);
  }
}

/**
 * Emails a course to the people picked: `{ userIds, dueOn?, note? }`.
 * Without `dueOn` it is due after the course's time to complete.
 */
export async function POST(request: Request, { params }: Params) {
  const actor = await getSessionUser();
  if (!actor) return fail(401, 'Authentication required.');
  const body = await request.json().catch(() => ({}));
  try {
    const course = await load(actor, params.courseId);
    const sent = await sendCourseToPeople(
      actor,
      course,
      body,
      originOf(request),
    );
    return ok({ ...sent, ...(await courseSendsView(course)) });
  } catch (e) {
    return onboardingFailure(e);
  }
}
