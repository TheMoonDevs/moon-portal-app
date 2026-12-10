import { randomBytes } from 'crypto';

import { db } from '@/lib/mongodb/db-client';
import { docToMarkdown, markdownToDoc } from '@/lib/workspace/pageMarkdown';
import { nowIso } from '@/lib/workspace/server';
import type { Course, CourseLesson, IntroCourseKey } from '@/models/onboarding';
import type { JsonObject } from '@/models/shared/base';

import {
  autoSendOf,
  cleanRoles,
  COURSE_SEND_STAGES,
  courseDays,
  MAX_COURSE_DAYS,
  MAX_SEND_WORKING_DAY,
} from './meta';

export const MAX_COURSE_TITLE = 120;
export const MAX_COURSE_DESCRIPTION = 600;
export const MAX_LESSONS = 60;
export const MAX_LESSON_TITLE = 160;
export const MAX_LESSON_BODY = 40000;
/** A lesson page's JSON, in characters (images are links, not data). */
export const MAX_LESSON_CONTENT = 400000;

/**
 * The two introductory courses every new hire gets on their first trial
 * day, before they are written: Portal 101 and AI 101.
 */
export const INTRO_COURSES: Record<
  IntroCourseKey,
  { title: string; description: string }
> = {
  portal101: {
    title: 'Portal 101',
    description:
      'How we work in the Portal: your worklog every working day, projects and tasks, and where to find things.',
  },
  ai101: {
    title: 'AI 101',
    description:
      'How we use Claude for our work, the plan you need, and how to set it up with the Portal.',
  },
};

export const INTRO_COURSE_KEYS: IntroCourseKey[] = ['portal101', 'ai101'];

/** What the one intro course was called before there were two. */
const OLD_INTRO_TITLE = 'Portal usage and guidance';

/** Which intro course a course is, or null. Older ones are Portal 101. */
export const introKeyOf = (
  course: Pick<Course, 'isIntro' | 'introKey'>,
): IntroCourseKey | null =>
  course.isIntro ? (course.introKey ?? 'portal101') : null;

export const lessonId = () => randomBytes(6).toString('hex');

/**
 * The company's intro courses, each made empty the first time it is needed.
 * A company's older single intro course becomes its Portal 101.
 */
export async function ensureIntroCourses(
  companyId: string,
  byUserId: string,
): Promise<Record<IntroCourseKey, Course>> {
  const found: Course[] = await db.course.findMany({
    where: { companyId, isIntro: true },
    orderBy: { createdAt: 'asc' },
  });
  const now = nowIso();
  const out = {} as Record<IntroCourseKey, Course>;
  for (const key of INTRO_COURSE_KEYS) {
    let course = found.find((c) => introKeyOf(c) === key) ?? null;
    if (course && !course.introKey) {
      // The older intro course: name it Portal 101 unless it was renamed.
      const renamed = course.title !== OLD_INTRO_TITLE;
      course = (await db.course.update({
        where: { id: course.id },
        data: {
          introKey: key,
          ...(renamed
            ? {}
            : {
                title: INTRO_COURSES[key].title,
                description: INTRO_COURSES[key].description,
              }),
          updatedAt: now,
        },
      })) as Course;
    }
    out[key] =
      course ??
      ((await db.course.create({
        data: {
          companyId,
          title: INTRO_COURSES[key].title,
          description: INTRO_COURSES[key].description,
          isIntro: true,
          introKey: key,
          // Not sent to new hires until someone writes it and marks it ready.
          ready: false,
          lessons: [],
          createdById: byUserId,
          updatedById: null,
          createdAt: now,
          updatedAt: now,
        },
      })) as Course);
  }
  return out;
}

/**
 * Whether a course is set up enough to send to new hires. An explicit
 * toggle wins; with none, a course with lessons counts as ready.
 */
export const courseIsReady = (course: Pick<Course, 'ready' | 'lessons'>) =>
  typeof course.ready === 'boolean'
    ? course.ready
    : (course.lessons ?? []).length > 0;

export interface IntroCourseLink {
  key: IntroCourseKey;
  title: string;
  /** Null while the course is marked not ready (it is left out). */
  url: string | null;
}

/**
 * The company's intro courses with their links, for onboarding emails and
 * the join page. A course that isn't ready has no link.
 */
export async function introCourseLinks(
  companyId: string,
  byUserId: string,
  origin: string,
): Promise<IntroCourseLink[]> {
  const courses = await ensureIntroCourses(companyId, byUserId);
  return INTRO_COURSE_KEYS.map((key) => ({
    key,
    title: courses[key].title,
    url: courseIsReady(courses[key])
      ? `${origin}/courses/${courses[key].id}`
      : null,
  }));
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/** The editable parts of a course from an untrusted body. */
export function parseCourseInput(body: Record<string, unknown>): {
  data: Partial<Course>;
  error: string | null;
} {
  const data: Partial<Course> = {};
  if ('title' in body) {
    data.title = text(body.title, MAX_COURSE_TITLE);
    if (!data.title) return { data, error: 'Give the course a title.' };
  }
  if ('description' in body)
    data.description = text(body.description, MAX_COURSE_DESCRIPTION) || null;
  if ('ready' in body) {
    if (typeof body.ready !== 'boolean')
      return { data, error: 'ready must be true or false.' };
    data.ready = body.ready;
  }
  if ('durationDays' in body) {
    const days = Math.round(Number(body.durationDays));
    if (!Number.isFinite(days) || days < 1 || days > MAX_COURSE_DAYS)
      return {
        data,
        error: `Time to complete is 1 to ${MAX_COURSE_DAYS} working days.`,
      };
    data.durationDays = days;
  }
  if ('autoSend' in body) {
    const raw = body.autoSend as Record<string, unknown> | null;
    if (!raw) data.autoSend = null;
    else {
      const day = Math.round(Number(raw.workingDay));
      if (
        !COURSE_SEND_STAGES.includes(raw.stage as never) ||
        !Number.isFinite(day) ||
        day < 1 ||
        day > MAX_SEND_WORKING_DAY
      )
        return {
          data,
          error: `Send it on working day 1 to ${MAX_SEND_WORKING_DAY} of the trial (TRIAL) or of being hired (HIRED).`,
        };
      data.autoSend = {
        stage: raw.stage as 'TRIAL' | 'HIRED',
        workingDay: day,
      };
    }
  }
  if ('roles' in body) {
    if (body.roles != null && !Array.isArray(body.roles))
      return { data, error: 'Roles must be a list of job roles.' };
    data.roles = cleanRoles(body.roles ?? []);
  }
  if ('lessons' in body) {
    if (!Array.isArray(body.lessons))
      return { data, error: 'Lessons must be a list.' };
    if (body.lessons.length > MAX_LESSONS)
      return { data, error: `A course can have up to ${MAX_LESSONS} lessons.` };
    const seen = new Set<string>();
    const lessons: CourseLesson[] = [];
    for (const raw of body.lessons as Array<Record<string, unknown>>) {
      if (!raw || typeof raw !== 'object') continue;
      const title = text(raw.title, MAX_LESSON_TITLE);
      if (!title) return { data, error: 'Every lesson needs a title.' };
      let id = typeof raw.id === 'string' ? raw.id.slice(0, 24) : '';
      if (!/^[a-z0-9]{6,24}$/.test(id) || seen.has(id)) id = lessonId();
      seen.add(id);
      // The page editor sends the page; Claude sends Markdown. Either way
      // both are kept, so the page and its Markdown always agree.
      let content: JsonObject;
      if (
        raw.content &&
        typeof raw.content === 'object' &&
        (raw.content as JsonObject).type === 'doc'
      ) {
        if (JSON.stringify(raw.content).length > MAX_LESSON_CONTENT)
          return { data, error: `"${title}" is too long for one lesson.` };
        content = raw.content as JsonObject;
      } else
        content = markdownToDoc(
          typeof raw.body === 'string'
            ? raw.body.slice(0, MAX_LESSON_BODY)
            : '',
        );
      lessons.push({
        id,
        title,
        body: docToMarkdown(content).slice(0, MAX_LESSON_BODY),
        content,
      });
    }
    data.lessons = lessons;
  }
  return { data, error: null };
}

/** A course as people see it, with how far `userId` got. */
export async function courseView(course: Course, userId: string | null) {
  const progress = userId
    ? await db.courseProgress.findFirst({
        where: { courseId: course.id, userId },
      })
    : null;
  // The last time it was sent to them: its due date shows on the course.
  const sent = userId
    ? await db.courseSend.findFirst({
        where: { courseId: course.id, userId },
        orderBy: { sentAt: 'desc' },
      })
    : null;
  return {
    id: course.id,
    companyId: course.companyId,
    title: course.title,
    description: course.description ?? null,
    isIntro: !!course.isIntro,
    introKey: introKeyOf(course),
    ready: courseIsReady(course),
    durationDays: courseDays(course),
    autoSend: autoSendOf(course),
    roles: cleanRoles(course.roles ?? []),
    dueOn: (sent?.dueOn ?? null) as string | null,
    lessons: course.lessons ?? [],
    updatedAt: course.updatedAt ?? null,
    doneLessonIds: (progress?.doneLessonIds ?? []) as string[],
    completedAt: (progress?.completedAt ?? null) as string | null,
  };
}

export type CourseView = Awaited<ReturnType<typeof courseView>>;

/** Marks a lesson done (or not) for someone. */
export async function setLessonDone(
  course: Course,
  userId: string,
  lesson: string,
  done: boolean,
) {
  if (!(course.lessons ?? []).some((l) => l.id === lesson))
    throw new Error('That lesson is not in this course.');
  const now = nowIso();
  const existing = await db.courseProgress.findFirst({
    where: { courseId: course.id, userId },
  });
  const before: string[] = existing?.doneLessonIds ?? [];
  const ids = done
    ? Array.from(new Set([...before, lesson]))
    : before.filter((id) => id !== lesson);
  const all = (course.lessons ?? []).every((l) => ids.includes(l.id));
  const completedAt =
    all && course.lessons.length ? (existing?.completedAt ?? now) : null;
  if (existing)
    return db.courseProgress.update({
      where: { id: existing.id },
      data: { doneLessonIds: ids, completedAt, updatedAt: now },
    });
  return db.courseProgress.create({
    data: {
      courseId: course.id,
      companyId: course.companyId,
      userId,
      doneLessonIds: ids,
      completedAt,
      createdAt: now,
      updatedAt: now,
    },
  });
}
