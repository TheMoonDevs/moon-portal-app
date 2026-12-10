import { isResendConfigured, sendEmail } from '@/lib/email/resend';
import { HIRING_EMAIL_TAGS, hiringFrom } from '@/lib/hiring/email';
import { db } from '@/lib/mongodb/db-client';
import { addDays, formatDay, todayIst } from '@/lib/onboarding/meta';
import {
  contactFor,
  defaultOrigin,
  OnboardingError,
} from '@/lib/onboarding/server';
import type { SessionUser } from '@/lib/permissions/server';
import { nowIso } from '@/lib/workspace/server';
import type {
  Course,
  CourseSend,
  CourseSendStage,
  Onboarding,
} from '@/models/onboarding';
import { ONBOARDING_STEP } from '@/models/onboarding';
import type { CompanyMember } from '@/models/workspace';
import { MEMBER_STATUS } from '@/models/workspace';

import { courseEmail } from './email';
import {
  autoSendDay,
  autoSendOf,
  cleanRoles,
  COURSE_SEND_CATCH_UP_DAYS,
  courseDays,
  courseIsFor,
  dueOnFor,
  ordinal,
  roleKey,
} from './meta';
import { courseIsReady, introKeyOf } from './server';

/*
 * Sending a course to people: by itself, on the working day of a trial or
 * of being hired that the course's settings name, or by hand to anyone in
 * the company. Each send is one email (lib/courses/email) with a due date,
 * kept as a CourseSend row, and written on the person's onboarding timeline
 * when they have one.
 */

const MAX_NOTE = 1000;
const MAX_PEOPLE = 100;

const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] || 'there';

const isDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value));

/** A hire's job role: what they were offered, else what they trialled as. */
export const hireRole = (hire: Pick<Onboarding, 'offer' | 'terms'>) =>
  hire.offer?.role || hire.terms?.role || null;

/** Someone's latest onboarding record in a company, if they came in that way. */
const onboardingOf = (
  companyId: string,
  userId: string,
): Promise<Onboarding | null> =>
  db.onboarding.findFirst({
    where: { companyId, userId },
    orderBy: { createdAt: 'desc' },
  });

/** A step on a hire's onboarding timeline for an email to them. */
async function timelineEmail(
  onboardingId: string,
  text: string,
  byUserId: string | null,
  sent: boolean,
  subject: string,
  data: Record<string, unknown> = {},
) {
  const at = nowIso();
  await db.onboarding.update({
    where: { id: onboardingId },
    data: {
      ...data,
      ...(sent ? { lastEmail: { at, subject } } : {}),
      updatedAt: at,
      history: { push: { at, byUserId, text, email: { sent } } },
    },
  });
}

interface Delivery {
  course: Course;
  companyName: string;
  person: { userId: string; email: string; name: string };
  onboarding: Onboarding | null;
  dueOn: string;
  why:
    | { how: 'SCHEDULE'; stage: CourseSendStage; workingDay: number }
    | { how: 'MANUAL' };
  sender: { id: string | null; name: string; email: string | null };
  note?: string | null;
  origin: string;
  /** A fixed key for an email that must go out once only. */
  onceKey: string;
}

/** Sends one course email, records it and writes the timeline step. */
async function deliver(d: Delivery): Promise<{ error: string | null }> {
  const { course, onboarding } = d;
  const today = todayIst();
  // AI 101 in a trial carries the Claude Pro notice, unless it already went.
  const claudePro =
    introKeyOf(course) === 'ai101' &&
    onboarding?.step === ONBOARDING_STEP.TRIAL &&
    !onboarding.trialStartEmails?.ai101At;
  const { subject, text, html } = courseEmail({
    firstName: firstNameOf(onboarding?.details?.preferredName || d.person.name),
    companyName: d.companyName,
    course: {
      title: course.title,
      description: course.description ?? null,
      lessons: (course.lessons ?? []).map((l) => l.title),
      url: `${d.origin}/courses/${course.id}`,
    },
    days: courseDays(course),
    dueOn: d.dueOn,
    sentOn: today,
    why: d.why,
    sender: d.sender,
    note: d.note,
    claudePro,
  });
  const res = isResendConfigured()
    ? await sendEmail(
        {
          from: hiringFrom(d.companyName),
          to: d.person.email,
          replyTo: d.sender.email,
          subject,
          text,
          html,
          tags: [...HIRING_EMAIL_TAGS, { name: 'kind', value: 'course' }],
        },
        d.onceKey,
      )
    : { error: 'Email is not set up on this server.' };
  const error = res.error ?? null;

  const when =
    d.why.how === 'SCHEDULE'
      ? ` (${ordinal(d.why.workingDay)} working day of ${d.why.stage === 'TRIAL' ? 'the trial' : 'being hired'})`
      : '';
  if (onboarding)
    await timelineEmail(
      onboarding.id,
      error
        ? `The course "${course.title}" email did not go out${when}: ${error}`
        : `Emailed the course "${course.title}"${when}, due ${formatDay(d.dueOn)}`,
      d.sender.id && d.why.how === 'MANUAL' ? d.sender.id : null,
      !error,
      subject,
      claudePro && !error
        ? {
            trialStartEmails: {
              ...(onboarding.trialStartEmails ?? {}),
              ai101At: nowIso(),
            },
          }
        : {},
    );
  if (error) return { error };

  const at = nowIso();
  await db.courseSend.create({
    data: {
      companyId: course.companyId,
      courseId: course.id,
      userId: d.person.userId,
      email: d.person.email,
      name: d.person.name,
      onboardingId: onboarding?.id ?? null,
      how: d.why.how,
      stage: d.why.how === 'SCHEDULE' ? d.why.stage : null,
      sentById: d.why.how === 'MANUAL' ? d.sender.id : null,
      sentAt: at,
      dueOn: d.dueOn,
      note: d.note ?? null,
      createdAt: at,
      updatedAt: at,
    },
  });
  return { error: null };
}

/* ------------------------------- by a person ------------------------------ */

export interface ManualSendResult {
  userId: string;
  name: string;
  sent: boolean;
  error: string | null;
}

/**
 * Sends a course to the people picked: `{ userIds, dueOn?, note? }`. Anyone
 * active in the company can be sent any course, whatever roles it is for.
 * Without a due date it is the course's time to complete, from today.
 */
export async function sendCourseToPeople(
  actor: SessionUser,
  course: Course,
  input: { userIds?: unknown; dueOn?: unknown; note?: unknown },
  origin: string,
): Promise<{ dueOn: string; results: ManualSendResult[] }> {
  if (!(course.lessons ?? []).length)
    throw new OnboardingError(
      409,
      'This course has no lessons yet. Write one before sending it.',
    );
  const ids = Array.from(
    new Set(
      (Array.isArray(input.userIds) ? input.userIds : []).filter(
        (id): id is string => typeof id === 'string' && !!id,
      ),
    ),
  );
  if (!ids.length) throw new OnboardingError(400, 'Pick who to send it to.');
  if (ids.length > MAX_PEOPLE)
    throw new OnboardingError(
      400,
      `Send to up to ${MAX_PEOPLE} people at a time.`,
    );
  const today = todayIst();
  let dueOn = dueOnFor(today, courseDays(course));
  if (input.dueOn != null && input.dueOn !== '') {
    if (!isDay(input.dueOn) || input.dueOn < today)
      throw new OnboardingError(400, 'The due date is today or a later day.');
    dueOn = input.dueOn;
  }
  const note =
    typeof input.note === 'string'
      ? input.note.trim().slice(0, MAX_NOTE) || null
      : null;

  const [company, members] = await Promise.all([
    db.company.findFirst({ where: { id: course.companyId } }),
    db.companyMember.findMany({
      where: {
        companyId: course.companyId,
        status: MEMBER_STATUS.ACTIVE,
        userId: { in: ids },
      },
    }) as Promise<CompanyMember[]>,
  ]);
  const active = new Set(members.map((m) => m.userId));
  const sender = {
    id: actor.id,
    name: actor.name?.trim() || company?.name || 'The team',
    email: actor.email ?? null,
  };

  const results: ManualSendResult[] = [];
  for (const userId of ids) {
    const user = await db.user.findFirst({
      where: { id: userId },
      select: { id: true, name: true, email: true, username: true },
    });
    const name = user?.name || user?.username || 'Someone';
    if (!user || !active.has(userId)) {
      results.push({
        userId,
        name,
        sent: false,
        error: 'They are not an active member of this company.',
      });
      continue;
    }
    const onboarding = await onboardingOf(course.companyId, userId);
    const email = user.email || onboarding?.email || '';
    if (!email) {
      results.push({ userId, name, sent: false, error: 'No email on file.' });
      continue;
    }
    const { error } = await deliver({
      course,
      companyName: company?.name ?? '',
      person: { userId, email, name },
      onboarding,
      dueOn,
      why: { how: 'MANUAL' },
      sender,
      note,
      origin,
      onceKey: `course-${course.id}-${userId}-${Date.now()}`,
    });
    results.push({ userId, name, sent: !error, error });
  }
  return { dueOn, results };
}

/* ------------------------------ by the course ----------------------------- */

export interface CourseRunResult {
  hire: string;
  sent: string[];
  skipped: string[];
  errors: string[];
}

/**
 * The automatic sends that are due: every ready course whose day a hire has
 * reached (today, or up to two days ago if a run was missed), for the job
 * roles the course is for, once per person. The daily job calls it for
 * everyone; onboarding calls it for one hire the moment a trial starts or
 * an offer is signed. `dryRun` returns what would go out without sending.
 */
export async function runCourseSends(
  options: { dryRun?: boolean; onboardingId?: string; origin?: string } = {},
): Promise<{
  checked: number;
  results: CourseRunResult[];
  /** Hires whose AI 101 course email carries (or would carry) the Claude Pro notice. */
  claudeProTo: string[];
}> {
  const today = todayIst();
  const origin = options.origin ?? defaultOrigin();
  const hires: Onboarding[] = options.onboardingId
    ? await db.onboarding.findMany({ where: { id: options.onboardingId } })
    : await db.onboarding.findMany({
        where: {
          step: {
            in: [
              ONBOARDING_STEP.TRIAL,
              ONBOARDING_STEP.OFFER,
              ONBOARDING_STEP.HIRED,
            ],
          },
        },
      });
  const coursesOf = new Map<string, Course[]>();
  const companyNames = new Map<string, string>();
  const results: CourseRunResult[] = [];
  const claudeProTo: string[] = [];

  for (const hire of hires) {
    if (!hire.userId) continue;
    if (!coursesOf.has(hire.companyId)) {
      const all: Course[] = await db.course.findMany({
        where: { companyId: hire.companyId },
        orderBy: { createdAt: 'asc' },
      });
      coursesOf.set(
        hire.companyId,
        all.filter((c) => courseIsReady(c) && !!autoSendOf(c)),
      );
      const company = await db.company.findFirst({
        where: { id: hire.companyId },
      });
      companyNames.set(hire.companyId, company?.name ?? '');
    }
    const out: CourseRunResult = {
      hire: options.dryRun ? hire.name : hire.id,
      sent: [],
      skipped: [],
      errors: [],
    };
    for (const course of coursesOf.get(hire.companyId) ?? []) {
      const auto = autoSendOf(course)!;
      const day = autoSendDay(course, hire);
      if (
        !day ||
        today < day ||
        today > addDays(day, COURSE_SEND_CATCH_UP_DAYS)
      )
        continue;
      if (!courseIsFor(course.roles, hireRole(hire))) {
        out.skipped.push(`${course.title} (not for their role)`);
        continue;
      }
      // The first-day Portal 101 email this replaced counts as sent.
      if (
        introKeyOf(course) === 'portal101' &&
        hire.trialStartEmails?.portal101At
      )
        continue;
      const [already, progress] = await Promise.all([
        db.courseSend.count({
          where: { courseId: course.id, userId: hire.userId },
        }),
        db.courseProgress.findFirst({
          where: { courseId: course.id, userId: hire.userId },
        }),
      ]);
      if (already || progress?.completedAt) continue;
      const carriesClaudePro =
        introKeyOf(course) === 'ai101' &&
        hire.step === ONBOARDING_STEP.TRIAL &&
        !hire.trialStartEmails?.ai101At;
      if (options.dryRun) {
        out.sent.push(course.title);
        if (carriesClaudePro) claudeProTo.push(hire.id);
        continue;
      }
      const latest: Onboarding | null = await db.onboarding.findFirst({
        where: { id: hire.id },
      });
      if (!latest) continue;
      const contact = await contactFor(latest);
      const { error } = await deliver({
        course,
        companyName:
          latest.terms?.companyName || companyNames.get(hire.companyId) || '',
        person: {
          userId: hire.userId,
          email: latest.email,
          name: latest.name,
        },
        onboarding: latest,
        dueOn: dueOnFor(today, courseDays(course)),
        why: {
          how: 'SCHEDULE',
          stage: auto.stage,
          workingDay: auto.workingDay,
        },
        sender: { id: contact.id, name: contact.name, email: contact.email },
        origin,
        onceKey: `course-${course.id}-${hire.userId}-${auto.stage}`,
      });
      if (error) out.errors.push(`${course.title}: ${error}`);
      else {
        out.sent.push(course.title);
        if (carriesClaudePro) claudeProTo.push(hire.id);
      }
    }
    if (out.sent.length || out.skipped.length || out.errors.length)
      results.push(out);
  }
  return { checked: hires.length, results, claudeProTo };
}

/* --------------------------------- screens -------------------------------- */

/**
 * What the course's Send and Settings dialogs show: who it went to and how
 * far each got, who it can be sent to, and the job roles to pick from.
 */
export async function courseSendsView(course: Course) {
  const today = todayIst();
  const [sends, progress, members, hires, openings] = await Promise.all([
    db.courseSend.findMany({
      where: { courseId: course.id },
      orderBy: { sentAt: 'desc' },
      take: 300,
    }) as Promise<CourseSend[]>,
    db.courseProgress.findMany({ where: { courseId: course.id } }),
    db.companyMember.findMany({
      where: { companyId: course.companyId, status: MEMBER_STATUS.ACTIVE },
    }) as Promise<CompanyMember[]>,
    db.onboarding.findMany({
      where: { companyId: course.companyId },
    }) as Promise<Onboarding[]>,
    db.jobOpening.findMany({
      where: { companyId: course.companyId },
      select: { title: true },
    }),
  ]);
  const userIds = Array.from(
    new Set([
      ...members.map((m) => m.userId),
      ...sends.map((s) => s.sentById).filter((id): id is string => !!id),
    ]),
  );
  const users: Array<{
    id: string;
    name?: string | null;
    username?: string | null;
    email?: string | null;
    avatar?: string | null;
    positionTitle?: string | null;
    isTestAccount?: boolean | null;
  }> = userIds.length
    ? await db.user.findMany({
        where: { id: { in: userIds } },
        select: {
          id: true,
          name: true,
          username: true,
          email: true,
          avatar: true,
          positionTitle: true,
          isTestAccount: true,
        },
      })
    : [];
  const userOf = new Map(users.map((u) => [u.id, u]));
  const nameOf = (id: string | null | undefined) =>
    (id && (userOf.get(id)?.name || userOf.get(id)?.username)) || null;
  const total = (course.lessons ?? []).length;
  const lessonIds = new Set((course.lessons ?? []).map((l) => l.id));
  const progressOf = new Map<
    string,
    { done: number; completedAt: string | null }
  >(
    (progress as Array<Record<string, any>>).map((p) => [
      p.userId,
      {
        done: ((p.doneLessonIds ?? []) as string[]).filter((id) =>
          lessonIds.has(id),
        ).length,
        completedAt: p.completedAt ?? null,
      },
    ]),
  );
  // Their latest onboarding record says whether they are still on trial.
  const hireOf = new Map<string, Onboarding>();
  for (const h of [...hires].sort((a, b) =>
    String(a.createdAt).localeCompare(String(b.createdAt)),
  ))
    if (h.userId) hireOf.set(h.userId, h);
  const lastSent = new Map<string, CourseSend>();
  for (const s of sends) if (!lastSent.has(s.userId)) lastSent.set(s.userId, s);

  const people = members
    .map((m) => {
      const user = userOf.get(m.userId);
      const hire = hireOf.get(m.userId);
      const role =
        (hire && hire.step !== ONBOARDING_STEP.ENDED ? hireRole(hire) : null) ||
        m.title ||
        user?.positionTitle ||
        null;
      const got = progressOf.get(m.userId);
      return {
        userId: m.userId,
        name: user?.name || user?.username || 'Someone',
        email: user?.email || hire?.email || null,
        avatar: user?.avatar ?? null,
        role,
        inTrial: hire?.step === ONBOARDING_STEP.TRIAL,
        forTheirRole: courseIsFor(course.roles, role),
        sentAt: lastSent.get(m.userId)?.sentAt ?? null,
        completedAt: got?.completedAt ?? null,
        isTestAccount: !!user?.isTestAccount,
      };
    })
    .filter((p) => !p.isTestAccount)
    .sort(
      (a, b) =>
        Number(b.inTrial) - Number(a.inTrial) || a.name.localeCompare(b.name),
    );

  const roles = new Map<string, string>();
  const addRole = (role: unknown) => {
    if (typeof role !== 'string' || !role.trim()) return;
    const tidy = role.trim().replace(/\s+/g, ' ');
    if (!roles.has(roleKey(tidy))) roles.set(roleKey(tidy), tidy);
  };
  cleanRoles(course.roles ?? []).forEach(addRole);
  people.forEach((p) => addRole(p.role));
  hires
    .filter((h) => h.step !== ONBOARDING_STEP.ENDED)
    .forEach((h) => addRole(hireRole(h)));
  (openings as Array<{ title?: string | null }>).forEach((o) =>
    addRole(o.title),
  );

  return {
    today,
    defaultDueOn: dueOnFor(today, courseDays(course)),
    sends: sends.map((s) => {
      const got = progressOf.get(s.userId);
      return {
        id: s.id,
        userId: s.userId,
        name: nameOf(s.userId) || s.name,
        how: s.how,
        stage: s.stage ?? null,
        sentBy: nameOf(s.sentById),
        sentAt: s.sentAt,
        dueOn: s.dueOn,
        done: got?.done ?? 0,
        total,
        completedAt: got?.completedAt ?? null,
        overdue: !got?.completedAt && s.dueOn < today,
      };
    }),
    people,
    roleOptions: Array.from(roles.values()).sort((a, b) => a.localeCompare(b)),
  };
}

export type CourseSendsView = Awaited<ReturnType<typeof courseSendsView>>;
