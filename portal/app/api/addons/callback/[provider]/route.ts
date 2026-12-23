import { type NextRequest, NextResponse } from 'next/server';

import {
  CONNECT_COOKIE,
  CONNECT_COOKIE_PATH,
  finishConnect,
  typeOfProvider,
} from '@/lib/addons/connect';
import { readState } from '@/lib/addons/secrets';
import { findAddon, requireProjectLead } from '@/lib/addons/server';
import type { ConnectResult } from '@/lib/addons/types';
import { originOf } from '@/lib/mcp/tokens';
import { APP_ROUTES } from '@/utils/constants/appInfo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Params = { params: { provider: string } };

/**
 * Where Google and Instagram send the browser after the owner signed in (or
 * did not). Always ends on the project's KPI tab, saying how it went.
 */
export async function GET(request: NextRequest, { params }: Params) {
  const origin = originOf(request);
  const query = request.nextUrl.searchParams;
  const type = typeOfProvider(params.provider);
  const state = readState(query.get('state'));
  // Not a sign-in that started here.
  if (!type || !state)
    return NextResponse.redirect(new URL(APP_ROUTES.projects, origin));

  const back = (result: ConnectResult) => {
    const url = new URL(
      `${APP_ROUTES.projects}/${encodeURIComponent(state.projectId)}`,
      origin,
    );
    url.search = new URLSearchParams({ view: 'kpi', addon: result }).toString();
    const response = NextResponse.redirect(url);
    response.cookies.set(CONNECT_COOKIE, '', {
      path: CONNECT_COOKIE_PATH,
      maxAge: 0,
    });
    return response;
  };

  if (
    state.expires < Date.now() ||
    request.cookies.get(CONNECT_COOKIE)?.value !== state.nonce
  )
    return back('expired');
  const { response, project, user } = await requireProjectLead(state.projectId);
  if (response || !project || !user || user.id !== state.userId)
    return back('failed');
  const addon = await findAddon(project.id, state.addonId);
  if (!addon || addon.type !== type) return back('failed');

  const code = query.get('code');
  if (!code) return back('denied');
  return back(await finishConnect(addon, code, user.id, origin));
}
