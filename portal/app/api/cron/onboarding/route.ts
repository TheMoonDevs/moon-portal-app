import { NextResponse } from 'next/server';

import { runTrialStartEmails } from '@/lib/onboarding/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/**
 * The first-trial-day emails (Portal 101 and AI 101) for every new hire
 * whose trial starts today; see sendTrialStartEmails in lib/onboarding/server.
 * A trial that starts the day access opens gets them straight away, so this
 * is for trials set to start later. vercel.json runs it daily at 03:00 UTC
 * (08:30 IST). When CRON_SECRET is set, Vercel sends it as a bearer token
 * and other callers are refused; with it, `?dryRun=1` returns what would go
 * out without sending (it shows names, so it is refused with no secret).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const dryRun =
    !!secret && new URL(request.url).searchParams.get('dryRun') === '1';
  const data = await runTrialStartEmails({ dryRun });
  return NextResponse.json({ status: 'success', data });
}
