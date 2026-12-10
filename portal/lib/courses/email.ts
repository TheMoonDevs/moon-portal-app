import { escapeHtml } from '@/lib/hiring/emailTemplates';
import { formatDay } from '@/lib/onboarding/meta';
import type { CourseSendStage } from '@/models/onboarding';

import { daysText, ordinal } from './meta';

/*
 * The email that sends a course to someone: what it is, what is inside, how
 * long they have and the day it is due, with a button to open it. The same
 * email goes out from a course's automatic send and when someone sends it
 * by hand.
 */

export interface CourseEmailContext {
  firstName: string;
  companyName: string;
  course: {
    title: string;
    description: string | null;
    lessons: string[];
    url: string;
  };
  /** Working days they have, counting the day it is sent. */
  days: number;
  /** YYYY-MM-DD. */
  dueOn: string;
  /** The day it goes out (YYYY-MM-DD), to say "today" for a same-day due date. */
  sentOn: string;
  /** Why they are getting it: a day of their trial or of being hired, or a person. */
  why:
    | { how: 'SCHEDULE'; stage: CourseSendStage; workingDay: number }
    | { how: 'MANUAL' };
  /** Who it is from; replies go to them. */
  sender: { name: string; email: string | null };
  /** A line from the person who sent it. */
  note?: string | null;
  /**
   * AI 101 during a trial: that a Claude Pro plan of their own is a must,
   * reimbursed only if they are selected.
   */
  claudePro?: boolean;
}

const CLAUDE_PRO = [
  'It is a must for the trial. The trial is paid, and the work cannot be done without it.',
  "If you don't have Claude Pro (or a higher plan) yet, please buy it yourself now at https://claude.ai. We ask you to invest at least that much in your trial.",
  'If you are selected and join us after the trial, we reimburse what you paid for it. Keep the receipt.',
  'If you are not selected, it is not reimbursed.',
];

const whyLine = (ctx: CourseEmailContext) => {
  const { why } = ctx;
  if (why.how === 'MANUAL')
    return `${ctx.sender.name} has sent you a course to complete.`;
  return why.stage === 'TRIAL'
    ? `It's the ${ordinal(why.workingDay)} working day of your trial, and this course is part of it.`
    : `Now that you have joined ${ctx.companyName}, this course is part of your ${ordinal(why.workingDay)} working day with us.`;
};

const dueLine = (ctx: CourseEmailContext) =>
  ctx.dueOn === ctx.sentOn
    ? `${formatDay(ctx.dueOn)} (today)`
    : formatDay(ctx.dueOn);

const lessonCount = (n: number) => `${n} ${n === 1 ? 'lesson' : 'lessons'}`;

const linked = (text: string) =>
  escapeHtml(text).replace(
    /https?:\/\/[^\s<]+[^\s<.,)]/g,
    (url) =>
      `<a href="${url}" style="color:#2563eb;text-decoration:underline">${url}</a>`,
  );

export function courseEmail(ctx: CourseEmailContext): {
  subject: string;
  text: string;
  html: string;
} {
  const { course } = ctx;
  const subject = `Your course at ${ctx.companyName}: ${course.title} (due ${formatDay(ctx.dueOn)})`;
  const footer = `You're getting this because you work with ${ctx.companyName}.`;
  const how =
    'Open each lesson, go through the video and the notes, and mark it done. The course is complete when every lesson is marked done.';
  const reach = ctx.sender.email
    ? `If anything is unclear, reply to this email or reach out to ${ctx.sender.name} (${ctx.sender.email}).`
    : `If anything is unclear, reach out to ${ctx.sender.name}.`;

  const text = [
    `Hi ${ctx.firstName},`,
    whyLine(ctx),
    `${course.title}${course.description ? `\n${course.description}` : ''}`,
    [
      `Lessons: ${course.lessons.length}`,
      `Time to complete: ${daysText(ctx.days)}`,
      `Complete it by: ${dueLine(ctx)}`,
    ].join('\n'),
    course.lessons.length
      ? `What's inside:\n${course.lessons.map((l, i) => `${i + 1}. ${l}`).join('\n')}`
      : '',
    `Open the course: ${course.url}`,
    how,
    ctx.claudePro
      ? `One thing you need before you start: a Claude Pro plan of your own.\n${CLAUDE_PRO.map((l) => `- ${l}`).join('\n')}`
      : '',
    ctx.note ? `A note from ${ctx.sender.name}:\n${ctx.note}` : '',
    reach,
    `${ctx.sender.name}\n${ctx.companyName}`,
    `--\n${footer}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const p = (inner: string, style = '') =>
    `<p style="margin:0 0 16px;${style}">${inner}</p>`;
  const row = (label: string, value: string, last = false) =>
    `<tr><td style="padding:10px 14px;color:#71717a;font-size:13px;white-space:nowrap;${last ? '' : 'border-bottom:1px solid #e4e4e7;'}">${label}</td><td style="padding:10px 14px;color:#18181b;font-size:14px;font-weight:600;${last ? '' : 'border-bottom:1px solid #e4e4e7;'}">${value}</td></tr>`;

  const body = [
    p(`Hi ${escapeHtml(ctx.firstName)},`),
    p(escapeHtml(whyLine(ctx))),
    `<div style="margin:0 0 18px;padding:18px 18px 16px;border:1px solid #e4e4e7;border-radius:12px">` +
      `<div style="color:#71717a;font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase">Course</div>` +
      `<div style="margin:4px 0 0;color:#18181b;font-size:21px;font-weight:700;line-height:1.3">${escapeHtml(course.title)}</div>` +
      (course.description
        ? `<div style="margin:8px 0 0;color:#52525b;font-size:14px;line-height:1.55">${escapeHtml(course.description)}</div>`
        : '') +
      `</div>`,
    `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 18px;border-collapse:separate;border-spacing:0;background:#fafafa;border:1px solid #e4e4e7;border-radius:12px">` +
      row('Lessons', String(course.lessons.length)) +
      row('Time to complete', escapeHtml(daysText(ctx.days))) +
      row('Complete it by', escapeHtml(dueLine(ctx)), true) +
      `</table>`,
    course.lessons.length
      ? `<div style="margin:0 0 6px;color:#18181b;font-size:14px;font-weight:600">What's inside (${lessonCount(course.lessons.length)})</div>` +
        `<ol style="margin:0 0 18px;padding-left:22px;color:#3f3f46">${course.lessons.map((l) => `<li style="margin:0 0 4px">${escapeHtml(l)}</li>`).join('')}</ol>`
      : '',
    `<div style="margin:0 0 10px"><a href="${escapeHtml(course.url)}" style="display:inline-block;padding:12px 22px;background:#18181b;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;border-radius:10px">Open the course</a></div>`,
    p(
      `Or open this link: <a href="${escapeHtml(course.url)}" style="color:#2563eb;text-decoration:underline">${escapeHtml(course.url)}</a>`,
      'color:#71717a;font-size:13px',
    ),
    p(escapeHtml(how)),
    ctx.claudePro
      ? `<div style="margin:0 0 18px;padding:14px 16px;background:#fffbeb;border:1px solid #fde68a;border-radius:12px">` +
        `<div style="margin:0 0 6px;color:#92400e;font-size:14px;font-weight:700">Before you start: a Claude Pro plan of your own</div>` +
        `<ul style="margin:0;padding-left:20px;color:#78350f;font-size:14px">${CLAUDE_PRO.map((l) => `<li style="margin:0 0 4px">${linked(l)}</li>`).join('')}</ul>` +
        `</div>`
      : '',
    ctx.note
      ? `<div style="margin:0 0 18px;padding:12px 16px;border-left:3px solid #d4d4d8;color:#3f3f46">` +
        `<div style="margin:0 0 4px;color:#71717a;font-size:12px">A note from ${escapeHtml(ctx.sender.name)}</div>` +
        `${escapeHtml(ctx.note).replace(/\n/g, '<br>')}</div>`
      : '',
    p(escapeHtml(reach)),
    p(
      `${escapeHtml(ctx.sender.name)}<br>${escapeHtml(ctx.companyName)}`,
      'margin-bottom:0',
    ),
  ].join('');

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:24px 12px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"><div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px 28px;color:#18181b;font-size:15px;line-height:1.6">${body}</div><p style="max-width:560px;margin:16px auto 0;text-align:center;color:#a1a1aa;font-size:12px;line-height:1.5">${escapeHtml(footer)}</p></body></html>`;

  return { subject, text, html };
}
