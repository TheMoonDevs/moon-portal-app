import { isResendConfigured, sendEmail } from '@/lib/email/resend';
import { HIRING_EMAIL_TAGS, hiringFrom } from '@/lib/hiring/email';
import { emailHtml } from '@/lib/hiring/emailTemplates';

import { formatDay, listTitles, todayIst } from './meta';

/*
 * The emails a new hire gets on the way in. They go out from the hiring
 * sender with the company's name, and replies reach their contact (the
 * hiring manager, or a company owner).
 */

export type OnboardingEmailKind =
  | 'details'
  | 'agreements'
  | 'access'
  | 'portal101'
  | 'ai101'
  | 'offer'
  | 'hired'
  | 'ended';

export interface OnboardingEmailContext {
  kind: OnboardingEmailKind;
  to: string;
  firstName: string;
  companyName: string;
  role: string;
  joinUrl: string;
  contact: { name: string; email: string | null; phone?: string | null };
  loginUrl?: string;
  /** Portal 101 and AI 101: the link to that course, when it is ready. */
  courseUrl?: string;
  /** Hired: the intro courses that are ready, to find again. */
  courses?: Array<{ title: string; url: string }>;
  passcode?: string | null;
  /** Onboarding without any documents to sign before access. */
  withoutAgreements?: boolean;
  /** The documents waiting for them in this round. */
  documentTitles?: string[];
  /** Whether they signed a Trial Policy (it sets out the trial pay). */
  trialPolicySigned?: boolean;
  signInEmail?: string | null;
  trialStartsOn?: string | null;
  trialEndsOn?: string | null;
  /** Ended trials: what they are paid, and for how many working days. */
  endedPay?: { amount: string; daysWorked: number | null } | null;
}

/** "Your Trial Policy and NDA are ready." */
const docsReady = (titles: string[] = []) =>
  !titles.length
    ? 'Your agreements are ready.'
    : titles.length === 1
      ? `Your ${titles[0]} is ready.`
      : `Your ${listTitles(titles)} are ready.`;

const contactLine = (c: OnboardingEmailContext['contact']) =>
  [c.name, c.email, c.phone].filter(Boolean).join(', ');

export function onboardingEmail(ctx: OnboardingEmailContext): {
  subject: string;
  text: string;
} {
  const hi = `Hi ${ctx.firstName},`;
  const help = `If anything is unclear, reach out to ${contactLine(ctx.contact)}.`;
  const sign = `${ctx.contact.name}\n${ctx.companyName}`;

  switch (ctx.kind) {
    case 'details':
      return {
        subject: `Welcome to ${ctx.companyName}: let's set up your Portal account`,
        text: `${hi}

Welcome to ${ctx.companyName}! We're glad you're joining us as ${ctx.role}.

We work in the Portal, so the first step is your account. Fill in your details and add a profile photo here. It takes about five minutes:

${ctx.joinUrl}

${ctx.withoutAgreements ? "Once it's in, we'll email your Portal sign-in." : "Next, you'll get your agreements to sign on the same page, then your Portal sign-in."}

${help}

${sign}`,
      };
    case 'agreements':
      return {
        subject: `Your agreements with ${ctx.companyName} are ready to sign`,
        text: `${hi}

Thanks for your details. ${docsReady(ctx.documentTitles)} Read ${(ctx.documentTitles?.length ?? 2) === 1 ? 'it and sign it' : 'them and sign each one'} here:

${ctx.joinUrl}

Once you've signed and we've countersigned, we'll email your Portal sign-in.

${help}

${sign}`,
      };
    case 'access':
      return {
        subject: `Your Portal sign-in for ${ctx.companyName}`,
        text: `${hi}

${ctx.withoutAgreements ? 'Your Portal access is open.' : 'Your agreements are signed by both sides, and your Portal access is open.'}

Sign in here: ${ctx.loginUrl}
${ctx.passcode ? `Your passcode: ${ctx.passcode}\n` : 'Use the passcode you already have.\n'}Google account to sign in with: ${ctx.signInEmail}

Your trial runs from ${formatDay(ctx.trialStartsOn)} to ${formatDay(ctx.trialEndsOn)}. Keep your passcode to yourself.

On your first trial day you'll get two short emails from us: Portal 101, on how the Portal works, and AI 101, on how we use Claude and what you need for it. Please go through both before you start your first task.

${help}

${sign}`,
      };
    case 'portal101':
      return {
        subject: `Portal 101: how we work at ${ctx.companyName}`,
        text: `${hi}

Your trial starts ${trialStartWord(ctx.trialStartsOn)}. All our work happens in the Portal: your tasks and projects, and the worklog you write every working day.

Portal 101 is a short introductory course on how it works. Please go through it before you start your first task:

${ctx.courseUrl}

${help}

${sign}`,
      };
    case 'ai101':
      return {
        subject: `AI 101: Claude for your trial at ${ctx.companyName}`,
        text: `${hi}

Your trial starts ${trialStartWord(ctx.trialStartsOn)}. At ${ctx.companyName} we do our work with AI, so you will use Claude every day from your first task.
${
  ctx.courseUrl
    ? `
AI 101 is a short introductory course on how we use Claude and how to set it up with the Portal:

${ctx.courseUrl}
`
    : ''
}
One thing you need before you start: a Claude Pro plan of your own.

- It is a must for the trial. The trial is paid, and the work cannot be done without it.
- If you don't have Claude Pro (or a higher plan) yet, please buy it yourself now at https://claude.ai. We ask you to invest at least that much in your trial.
- If you are selected and join us after the trial, we reimburse what you paid for it. Keep the receipt.
- If you are not selected, it is not reimbursed.

${help}

${sign}`,
      };
    case 'offer':
      return {
        subject: `Your offer from ${ctx.companyName}`,
        text: `${hi}

Your trial is complete, and we'd love you to stay. Your offer letter and Work Agreement are ready to sign here:

${ctx.joinUrl}

Once both are signed, we'll set up your introductory call.

${help}

${sign}`,
      };
    case 'hired':
      return {
        subject: `Welcome to the team at ${ctx.companyName}`,
        text: `${hi}

Everything is signed. You're now a full member of ${ctx.companyName}.
${
  ctx.courses?.length
    ? `
The introductory courses are still there whenever you need them:

${ctx.courses.map((c) => `${c.title}: ${c.url}`).join('\n')}
`
    : ''
}
${ctx.contact.name} will be in touch for your introductory call.

${sign}`,
      };
    case 'ended':
      return {
        subject: `Your trial at ${ctx.companyName}`,
        text: `${hi}

Thank you for the work you put in during your trial. We've decided not to continue, and your Portal access has now closed.

${endedPayLine(ctx)}

${help}

${sign}`,
      };
  }
}

/** "today", or "on Mon, 23 Nov 2026" when the email goes out another day. */
const trialStartWord = (startsOn?: string | null) =>
  !startsOn || startsOn === todayIst() ? 'today' : `on ${formatDay(startsOn)}`;

/** How an ended trial is paid, with the amount when it is known. */
function endedPayLine(ctx: OnboardingEmailContext) {
  const basis = ctx.trialPolicySigned
    ? 'as your Trial Policy sets out'
    : 'as agreed with you';
  const pay = ctx.endedPay;
  if (!pay) return `Your trial will be paid ${basis}.`;
  const days =
    pay.daysWorked == null
      ? ''
      : ` for the ${pay.daysWorked} working ${pay.daysWorked === 1 ? 'day' : 'days'} you worked`;
  return `You will be paid ${pay.amount}${days}, ${basis}.`;
}

/** Sends one onboarding email. Returns an error message, or null when sent. */
export async function sendOnboardingEmail(
  ctx: OnboardingEmailContext,
  idempotencyKey: string,
): Promise<{ subject: string; error: string | null }> {
  const { subject, text } = onboardingEmail(ctx);
  if (!isResendConfigured())
    return { subject, error: 'Email is not set up on this server.' };
  const footer = `You're getting this because you're joining ${ctx.companyName}.`;
  const res = await sendEmail(
    {
      from: hiringFrom(ctx.companyName),
      to: ctx.to,
      replyTo: ctx.contact.email,
      subject,
      text: `${text}\n\n--\n${footer}`,
      html: emailHtml(text, footer),
      tags: [
        ...HIRING_EMAIL_TAGS,
        { name: 'kind', value: `onboarding-${ctx.kind}` },
      ],
    },
    idempotencyKey,
  );
  return { subject, error: res.error ?? null };
}
