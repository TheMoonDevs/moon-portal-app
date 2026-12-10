import { NextResponse } from 'next/server';

import { runPolicyReminders } from '@/lib/policies/reminders';

export const dynamic = 'force-dynamic';

/**
 * Holiday review reminders (lib/policies/reminders.ts): everyone in
 * January, new joiners in their first month. vercel.json runs it daily at
 * 03:30 UTC (09:00 IST). `?dry=1` lists who would get one without sending.
 * When CRON_SECRET is set, other callers are refused.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const dry = new URL(request.url).searchParams.get('dry') === '1';
  return NextResponse.json({
    status: 'success',
    data: await runPolicyReminders(new Date(), dry),
  });
}
