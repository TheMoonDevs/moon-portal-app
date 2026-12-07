import { NextResponse } from 'next/server';

import { runBudgetDaily } from '@/lib/budget/daily';
import { runPaymentsDaily } from '@/lib/payments/daily';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * The daily payments job (see lib/payments/daily), and the budget's
 * renewal and bank balance reminders (lib/budget/daily). vercel.json runs it at
 * 02:45 UTC (08:15 IST). When CRON_SECRET is set, Vercel sends it as a
 * bearer token and other callers are refused; with it, `?dryRun=1` counts
 * what is due without making anything or sending reminders.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const dryRun =
    !!secret && new URL(request.url).searchParams.get('dryRun') === '1';
  const data = await runPaymentsDaily({ dryRun });
  const budget = await runBudgetDaily({ dryRun }).catch((e) => {
    console.error('[budget] daily', e);
    return { error: String(e) };
  });
  return NextResponse.json({ status: 'success', data, budget });
}
