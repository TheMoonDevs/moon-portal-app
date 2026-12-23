import { NextResponse } from 'next/server';

import {
  CONNECT_COOKIE,
  CONNECT_COOKIE_PATH,
  CONNECT_MINUTES,
  startConnect,
} from '@/lib/addons/connect';
import {
  findAddon,
  requireProjectLead,
  signInReady,
} from '@/lib/addons/server';
import { originOf } from '@/lib/mcp/tokens';
import { fail } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

type Params = { params: { projectId: string; addonId: string } };

/**
 * Where a lead's Connect button leads: on to Google's or Instagram's own
 * sign-in page. They come back through /api/addons/callback/<provider>.
 */
export async function GET(request: Request, { params }: Params) {
  const { response, project, user } = await requireProjectLead(
    params.projectId,
  );
  if (response || !project || !user)
    return response ?? fail(401, 'Authentication required.');
  const addon = await findAddon(project.id, params.addonId);
  if (!addon) return fail(404, 'That addon is gone. Refresh and try again.');
  if (!signInReady(addon.type))
    return fail(400, 'Signing in is not set up on the portal yet.');

  const origin = originOf(request);
  const { url, nonce } = startConnect(addon, user.id, origin);
  const redirect = NextResponse.redirect(url);
  redirect.cookies.set(CONNECT_COOKIE, nonce, {
    httpOnly: true,
    // Lax, so it is still sent when Google or Instagram leads back here.
    sameSite: 'lax',
    secure: origin.startsWith('https:'),
    path: CONNECT_COOKIE_PATH,
    maxAge: CONNECT_MINUTES * 60,
  });
  return redirect;
}
