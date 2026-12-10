import { NextResponse } from 'next/server';

import { runOnboardingSends } from '@/lib/onboarding/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/**
 * The course emails that are due: every ready course whose day a hire has
 * reached (the Nth working day of their trial or of being hired, set on the
 * course), and the Claude Pro notice of a first trial day; see
 * runOnboardingSends in lib/onboarding/server and lib/courses/sends. A trial
 * that starts the day access opens gets its first-day courses straight away,
 * so this is for every later day. vercel.json runs it daily at 03:00 UTC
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
  const data = await runOnboardingSends({ dryRun });
  return NextResponse.json({ status: 'success', data });
}
