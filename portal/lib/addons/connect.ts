import { randomBytes } from 'crypto';

import { db } from '@/lib/mongodb/db-client';
import { nowIso } from '@/lib/workspace/server';
import type { ProjectAddon } from '@/models/addons';

import { finishGoogleSignIn, googleSignInUrl } from './google';
import {
  accountOf,
  finishInstagramSignIn,
  instagramSignInUrl,
} from './instagram';
import { type AddonSecret, encryptSecret, signState } from './secrets';
import { identityData } from './server';
import { AddonError, type Identity } from './service';
import type { AddonType, ConnectResult } from './types';
import { channelOf, findChannels } from './youtube';

/*
 * Connecting a box: a lead presses Connect, the account's owner signs in at
 * Google or Instagram in that browser, and comes back to
 * /api/addons/callback/<provider>. Server only.
 *
 * `state` says which box it is for. It is signed, lasts ten minutes, and
 * only counts in the browser that has the matching cookie. What comes back
 * is only kept when the account that signed in is the one in the box.
 */

export const CONNECT_COOKIE = 'portal_addon_connect';
export const CONNECT_COOKIE_PATH = '/api/addons/callback';
export const CONNECT_MINUTES = 10;

/** The last part of the callback address, by kind. */
const PROVIDERS = { YOUTUBE: 'google', INSTAGRAM: 'instagram' } as const;
type Connectable = keyof typeof PROVIDERS;

export const typeOfProvider = (provider: string): Connectable | null =>
  (Object.keys(PROVIDERS) as Connectable[]).find(
    (type) => PROVIDERS[type] === provider,
  ) ?? null;

const redirectUri = (origin: string, type: Connectable) =>
  `${origin}/api/addons/callback/${PROVIDERS[type]}`;

const isConnectable = (type: AddonType): type is Connectable =>
  type in PROVIDERS;

/** Where to send the browser to sign in, and the cookie to go with it. */
export function startConnect(
  addon: ProjectAddon,
  userId: string,
  origin: string,
): { url: string; nonce: string } {
  if (!isConnectable(addon.type))
    throw new AddonError('setup', 'This kind of box has nothing to connect.');
  const nonce = randomBytes(24).toString('base64url');
  const state = signState({
    addonId: addon.id,
    projectId: addon.projectId,
    userId,
    nonce,
    expires: Date.now() + CONNECT_MINUTES * 60_000,
  });
  const back = redirectUri(origin, addon.type);
  return {
    nonce,
    url:
      addon.type === 'YOUTUBE'
        ? googleSignInUrl(back, state)
        : instagramSignInUrl(back, state),
  };
}

type SignIn =
  | { result: Exclude<ConnectResult, 'connected'> }
  | { result: 'connected'; identity: Identity; secret: AddonSecret };

async function signInGoogle(
  addon: ProjectAddon,
  code: string,
  back: string,
): Promise<SignIn> {
  const { accessToken, refreshToken, allowedAll } = await finishGoogleSignIn(
    code,
    back,
  );
  if (!allowedAll) return { result: 'missing-access' };
  if (!refreshToken) return { result: 'failed' };
  const auth = { token: accessToken };
  const [channel, own] = await Promise.all([
    channelOf(addon, auth),
    findChannels({ mine: 'true' }, auth),
  ]);
  return own.some((c) => c.externalId === channel.externalId)
    ? {
        result: 'connected',
        identity: channel,
        secret: { token: refreshToken },
      }
    : { result: 'wrong-account' };
}

async function signInInstagram(
  addon: ProjectAddon,
  code: string,
  back: string,
): Promise<SignIn> {
  const { secret, allowedAll } = await finishInstagramSignIn(code, back);
  if (!allowedAll) return { result: 'missing-access' };
  const account = await accountOf(secret.token);
  return account.externalId === addon.externalId ||
    account.handle.toLowerCase() === `@${addon.ref}`
    ? { result: 'connected', identity: account, secret }
    : { result: 'wrong-account' };
}

/** Finishes a sign-in with the code that came back, and says how it went. */
export async function finishConnect(
  addon: ProjectAddon,
  code: string,
  userId: string,
  origin: string,
): Promise<ConnectResult> {
  if (!isConnectable(addon.type)) return 'failed';
  try {
    const back = redirectUri(origin, addon.type);
    const signIn = await (
      addon.type === 'YOUTUBE' ? signInGoogle : signInInstagram
    )(addon, code, back);
    if (signIn.result !== 'connected') return signIn.result;
    const now = nowIso();
    await db.projectAddon.update({
      where: { id: addon.id },
      data: {
        ...identityData(signIn.identity),
        connection: 'ON',
        connectedAt: now,
        connectedById: userId,
        secret: encryptSecret(addon.id, signIn.secret),
        problem: null,
        // Due straight away, so the page reads the new numbers when it opens.
        statsAt: null,
        triedAt: null,
        updatedAt: now,
      },
    });
    return 'connected';
  } catch (error) {
    if (!(error instanceof AddonError))
      console.error('[addons] connect', addon.type, addon.id, error);
    // The link in the box leads nowhere, so no account can match it.
    return error instanceof AddonError && error.code === 'not-found'
      ? 'wrong-account'
      : 'failed';
  }
}
