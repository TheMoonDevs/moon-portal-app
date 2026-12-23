import { growthOf } from './history';
import type { AddonSecret } from './secrets';
import {
  AddonError,
  call,
  type Identity,
  jsonOf,
  type ServiceReading,
} from './service';
import type { AddonChange } from './types';

/*
 * A GitHub repo's numbers. Server only. Public repos need no key at all,
 * but GitHub then answers only 60 questions an hour for the whole server;
 * ADDONS_GITHUB_TOKEN (a token with no permissions is enough) raises that to
 * 5,000.
 *
 * A private repo needs its own read-only token, given when the box is
 * added. The portal's token is never used for one: anyone who leads a
 * project could otherwise look into any repo that token can see.
 */

const API = 'https://api.github.com';

/** The token to ask with, and whether it came with the box. */
type Auth = { token: string; own: boolean } | null;

const authFor = (secret: AddonSecret | null): Auth => {
  if (secret) return { token: secret.token, own: true };
  const token = process.env.ADDONS_GITHUB_TOKEN?.trim();
  return token ? { token, own: false } : null;
};

const NOT_FOUND =
  'GitHub can’t show this repo. Check the link, or add an access token if it is private.';

async function github(
  path: string,
  auth: Auth,
  /** Statuses that are an answer here rather than a failure. */
  allow: number[] = [],
): Promise<Response> {
  const response = await call('GitHub', `${API}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'portal-kpi-addons',
      ...(auth && { Authorization: `Bearer ${auth.token}` }),
    },
  });
  if (response.ok || allow.includes(response.status)) return response;
  if (
    response.status === 429 ||
    (response.status === 403 &&
      (response.headers.get('x-ratelimit-remaining') === '0' ||
        response.headers.has('retry-after')))
  )
    throw new AddonError(
      'limit',
      'GitHub’s limit is used up for now. It tries again within the hour.',
    );
  if (response.status === 404 || response.status === 451)
    throw new AddonError('not-found', NOT_FOUND);
  if (response.status === 401 && auth && !auth.own)
    throw new AddonError(
      'setup',
      'GitHub did not accept the portal’s token. An admin needs to check it.',
    );
  if (response.status === 401)
    throw new AddonError(
      'auth',
      'This access token does not work. Make a new one and add the repo with it.',
    );
  // 422 is what a search says about a repo the token may not look into.
  if (auth?.own && (response.status === 403 || response.status === 422))
    throw new AddonError(
      'auth',
      'The access token can’t read everything it needs: Contents and Pull requests, read-only.',
    );
  throw new AddonError('down', 'GitHub could not give the numbers just now.');
}

/** "owner/repo" as part of an address. */
const pathOf = (ref: string) =>
  ref.split('/').map(encodeURIComponent).join('/');

type Repo = Identity & {
  /** The name GitHub knows it by now; repos get renamed. */
  fullName: string;
  stars: number;
  /** GitHub counts open pull requests as issues here. */
  openIssuesAndPulls: number;
};

/** The repo behind an addon's link. */
export async function repoOf(
  addon: { ref: string },
  secret: AddonSecret | null,
): Promise<Repo> {
  const repo = (await jsonOf<{
    id: number;
    full_name: string;
    html_url: string;
    private: boolean;
    stargazers_count: number;
    open_issues_count: number;
    owner?: { avatar_url?: string };
  }>(await github(`/repos/${pathOf(addon.ref)}`, authFor(secret))))!;
  if (repo.private && !secret) throw new AddonError('not-found', NOT_FOUND);
  return {
    externalId: String(repo.id),
    fullName: repo.full_name,
    title: repo.full_name.split('/')[1],
    handle: repo.full_name,
    url: repo.html_url,
    image: repo.owner?.avatar_url ?? null,
    stars: repo.stargazers_count,
    openIssuesAndPulls: repo.open_issues_count,
  };
}

/**
 * How many things a list holds. Asked one per page, the number of the last
 * page is the count, so nothing else has to be downloaded.
 */
async function countOf(path: string, auth: Auth): Promise<number> {
  const response = await github(
    `${path}${path.includes('?') ? '&' : '?'}per_page=1`,
    auth,
    // An empty repo has no commits to list; GitHub calls that a conflict.
    [409],
  );
  if (!response.ok) return 0;
  const last = (response.headers.get('link') ?? '').match(
    /[?&]page=(\d+)>;\s*rel="last"/,
  );
  if (last) return Number(last[1]);
  const list = await jsonOf<unknown[]>(response);
  return Array.isArray(list) ? list.length : 0;
}

/** Most results a search gives at once. */
const SEARCH_PAGE = 100;

/** The merged pull requests of a repo: how many, and the latest of them. */
async function mergedPulls(
  fullName: string,
  auth: Auth,
  since?: string,
): Promise<{ total: number; mergedAt: string[] }> {
  const q = [
    `repo:${fullName}`,
    'is:pr',
    'is:merged',
    ...(since ? [`merged:>=${since}`] : []),
  ].join(' ');
  const response = await github(
    `/search/issues?${new URLSearchParams({
      q,
      per_page: String(since ? SEARCH_PAGE : 1),
    })}`,
    auth,
  );
  const found = await jsonOf<{
    total_count?: number;
    items?: { closed_at?: string; pull_request?: { merged_at?: string } }[];
  }>(response);
  return {
    total: found?.total_count ?? 0,
    mergedAt: (found?.items ?? []).map(
      (pull) => pull.pull_request?.merged_at ?? pull.closed_at ?? '',
    ),
  };
}

const HOUR = 3_600_000;

/** Reads everything a repo's box shows. */
export async function readGitHub(
  addon: { ref: string },
  secret: AddonSecret | null,
): Promise<ServiceReading> {
  const auth = authFor(secret);
  const { fullName, stars, openIssuesAndPulls, ...identity } = await repoOf(
    addon,
    secret,
  );

  const now = new Date();
  // GitHub does not take fractions of a second.
  const ago = (hours: number) =>
    `${new Date(now.getTime() - hours * HOUR).toISOString().slice(0, 19)}Z`;
  const twoDays = ago(48);
  const fourWeeks = ago(28 * 24);

  const repo = `/repos/${pathOf(fullName)}`;
  const commits = (since?: string) =>
    countOf(`${repo}/commits${since ? `?since=${since}` : ''}`, auth);
  const [
    allCommits,
    commits28d,
    commits48h,
    openPulls,
    { total: allMerged },
    { total: merged28d, mergedAt },
  ] = await Promise.all([
    commits(),
    commits(fourWeeks),
    commits(twoDays),
    countOf(`${repo}/pulls?state=open`, auth),
    mergedPulls(fullName, auth),
    mergedPulls(fullName, auth, fourWeeks),
  ]);
  // GitHub allows few searches a minute, so the last two days are counted
  // from the same answer unless it did not hold them all.
  const merged48h =
    merged28d <= mergedAt.length
      ? mergedAt.filter((at) => at >= twoDays).length
      : (await mergedPulls(fullName, auth, twoDays)).total;

  const since = (from: string, value: number): AddonChange => ({
    value,
    from,
    to: now.toISOString(),
  });
  const openIssues = Math.max(0, openIssuesAndPulls - openPulls);
  return {
    identity,
    totals: { stars },
    stats: (readings) => ({
      metrics: [
        {
          key: 'commits',
          label: 'Commits',
          value: allCommits,
          last48h: since(twoDays, commits48h),
          last28d: since(fourWeeks, commits28d),
          note: 'On the main branch.',
        },
        {
          key: 'merged',
          label: 'Merged PRs',
          value: allMerged,
          last48h: since(twoDays, merged48h),
          last28d: since(fourWeeks, merged28d),
          note: 'Pull requests that were merged.',
        },
        {
          key: 'stars',
          label: 'Stars',
          value: stars,
          ...growthOf(readings, 'stars'),
        },
      ],
      facts: [
        `${openIssues.toLocaleString('en-US')} open ${openIssues === 1 ? 'issue' : 'issues'}`,
        `${openPulls.toLocaleString('en-US')} open pull ${openPulls === 1 ? 'request' : 'requests'}`,
      ],
    }),
  };
}
