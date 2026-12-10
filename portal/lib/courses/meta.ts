import { addDays, workingDaysBetween } from '@/lib/onboarding/meta';
import type {
  Course,
  CourseAutoSend,
  CourseSendStage,
  Onboarding,
} from '@/models/onboarding';
import { ONBOARDING_STEP } from '@/models/onboarding';

/*
 * A course's sending rules, in one place for the server and the screens:
 * how long someone has for it, the day it goes out by itself, and the job
 * roles it is for. No database here.
 */

/** Working days to complete a course when none is set. */
export const DEFAULT_COURSE_DAYS = 1;
export const MAX_COURSE_DAYS = 60;
/** The latest working day of a trial or of being hired a course can go on. */
export const MAX_SEND_WORKING_DAY = 30;
export const MAX_COURSE_ROLES = 30;
export const MAX_ROLE_LENGTH = 80;
/** How long after its day an automatic send may still go out. */
export const COURSE_SEND_CATCH_UP_DAYS = 2;

export const COURSE_SEND_STAGES: CourseSendStage[] = ['TRIAL', 'HIRED'];

export const isWorkingDay = (day: string) => workingDaysBetween(day, day) === 1;

/** The day itself when it is a working day, else the next Monday. */
export const workingDayOnOrAfter = (day: string) => {
  let d = day;
  while (!isWorkingDay(d)) d = addDays(d, 1);
  return d;
};

/**
 * The Nth working day counting from `start`: 1 is `start` itself (or the
 * Monday after, when it falls on a weekend), 2 the working day after that.
 */
export function nthWorkingDay(start: string, n: number) {
  let day = workingDayOnOrAfter(start);
  for (let i = 1; i < Math.max(1, Math.round(n)); i++)
    day = workingDayOnOrAfter(addDays(day, 1));
  return day;
}

const whole = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Working days someone has for a course, counting the day it is sent. */
export const courseDays = (course: Pick<Course, 'durationDays'>) =>
  whole(course.durationDays, 1, MAX_COURSE_DAYS, DEFAULT_COURSE_DAYS);

/** The day a course sent on `sentOn` is due: the last of its working days. */
export const dueOnFor = (sentOn: string, days: number) =>
  nthWorkingDay(sentOn, days);

/**
 * The day a course goes out by itself, or null when it doesn't. An intro
 * course nobody has set up goes on the first working day of the trial.
 */
export function autoSendOf(
  course: Pick<Course, 'autoSend' | 'isIntro'>,
): CourseAutoSend | null {
  const raw = course.autoSend;
  if (raw === undefined)
    return course.isIntro ? { stage: 'TRIAL', workingDay: 1 } : null;
  if (!raw || !COURSE_SEND_STAGES.includes(raw.stage)) return null;
  return {
    stage: raw.stage,
    workingDay: whole(raw.workingDay, 1, MAX_SEND_WORKING_DAY, 1),
  };
}

/** The IST day of a moment. */
export const istDay = (iso: string) =>
  new Date(Date.parse(iso) + 5.5 * 3600000).toISOString().slice(0, 10);

/**
 * The day a hire reaches a course's automatic send, or null when the send
 * is not for where they are (a trial course once they are hired, say).
 */
export function autoSendDay(
  course: Pick<Course, 'autoSend' | 'isIntro'>,
  hire: Pick<
    Onboarding,
    'step' | 'trialStartsOn' | 'trialEndsOn' | 'hiredAt' | 'offer'
  >,
): string | null {
  const auto = autoSendOf(course);
  if (!auto) return null;
  if (auto.stage === 'TRIAL') {
    // Still in the trial's days, also once it is confirmed and the offer is out.
    const inTrial =
      hire.step === ONBOARDING_STEP.TRIAL ||
      hire.step === ONBOARDING_STEP.OFFER;
    if (!inTrial || !hire.trialStartsOn) return null;
    const day = nthWorkingDay(hire.trialStartsOn, auto.workingDay);
    return hire.trialEndsOn && day > hire.trialEndsOn ? null : day;
  }
  if (hire.step !== ONBOARDING_STEP.HIRED || !hire.hiredAt) return null;
  // Hired from the day everything was signed, or the joining date if later.
  const signed = istDay(hire.hiredAt);
  const joining = hire.offer?.joiningDate ?? '';
  return nthWorkingDay(joining > signed ? joining : signed, auto.workingDay);
}

/** "1st", "2nd", "3rd", "11th". */
export const ordinal = (n: number) => {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
};

export const STAGE_WORDS: Record<CourseSendStage, string> = {
  TRIAL: 'their trial',
  HIRED: 'being hired',
};

/** "On the 2nd working day of their trial", or that it isn't sent. */
export const autoSendText = (auto: CourseAutoSend | null) =>
  auto
    ? `On the ${ordinal(auto.workingDay)} working day of ${STAGE_WORDS[auto.stage]}`
    : 'Not sent by itself';

export const daysText = (n: number) =>
  `${n} working ${n === 1 ? 'day' : 'days'}`;

/** Job roles are compared without case or extra spaces. */
export const roleKey = (role: string) =>
  role.trim().toLowerCase().replace(/\s+/g, ' ');

/** A tidy list of job roles from anything: trimmed, no repeats, capped. */
export function cleanRoles(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const role = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_ROLE_LENGTH);
    if (!role || seen.has(roleKey(role))) continue;
    seen.add(roleKey(role));
    out.push(role);
    if (out.length >= MAX_COURSE_ROLES) break;
  }
  return out;
}

/** Whether a course is for someone's job role. No roles set is everyone. */
export const courseIsFor = (
  roles: string[] | null | undefined,
  role: string | null | undefined,
) =>
  !roles?.length || (!!role && roles.some((r) => roleKey(r) === roleKey(role)));
