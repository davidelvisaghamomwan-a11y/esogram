/**
 * Live links.
 *
 * Every path below is a file route, so the same table works for a cold start, a
 * warm link and an in-app tap:
 *
 *   /live/go                  app/live/go.tsx
 *   /live/:liveId             app/live/[liveId].tsx
 *   /live/:liveId/comments    app/live/[liveId]/comments.tsx
 *   /live/:liveId/gifts       app/live/[liveId]/gifts.tsx
 *   /live/schedule            app/live/schedule.tsx
 *   /live/archive             app/live/archive.tsx
 *
 * `instaclone://live/123` and `https://instaclone.app/live/123` both open the
 * stream. `instaclone://live/go`, `/live/schedule` and `/live/archive` are the
 * static screens, checked before the id so "go" is never an id.
 */
import { APP_SCHEME, INSTAGRAM_DOMAIN } from '@/utils/deepLink';

export const LIVE_LINK_PATHS = {
  'live/go': 'live/go',
  'live/watch': 'live/:liveId',
  'live/comments': 'live/:liveId/comments',
  'live/gifts': 'live/:liveId/gifts',
  'live/schedule': 'live/schedule',
  'live/archive': 'live/archive',
} as const;

export type LiveScreenName = keyof typeof LIVE_LINK_PATHS;

/** instaclone://live/123, instaclone://live/123/gifts, instaclone://live/go */
export function buildLiveLink(name: LiveScreenName, liveId = ''): string {
  const path = LIVE_LINK_PATHS[name].replace(':liveId', encodeURIComponent(liveId));
  return `${APP_SCHEME}${path}`;
}

/** The https form, for Share. */
export function buildLiveWebLink(name: LiveScreenName, liveId = ''): string {
  const path = LIVE_LINK_PATHS[name].replace(':liveId', encodeURIComponent(liveId));
  return `${INSTAGRAM_DOMAIN}/${path}`;
}

/** https://instaclone.app/live/123 — what the Share button sends. */
export function shareLiveLink(liveId: string): string {
  return buildLiveWebLink('live/watch', liveId);
}

const PREFIXES = [
  'instaclone://',
  'https://instaclone.app/',
  'https://instaclone.app',
  'https://www.instaclone.app/',
  'esogram://',
];

export type ParsedLiveLink = {
  screen: LiveScreenName | null;
  path: string;
  liveId: string | null;
  params: Record<string, string>;
};

/**
 * Reads a live link. Returns null for a foreign URL.
 *
 *   instaclone://live/123          -> { screen: 'live/watch', path: '/live/123' }
 *   instaclone://live/123/gifts    -> { screen: 'live/gifts', path: '/live/123/gifts' }
 *   https://instaclone.app/live/go -> { screen: 'live/go', path: '/live/go' }
 */
export function parseLiveLink(url: string | null | undefined): ParsedLiveLink | null {
  if (!url) return null;
  const prefix = PREFIXES.find((candidate) =>
    url.trim().toLowerCase().startsWith(candidate.toLowerCase())
  );
  if (!prefix) return null;

  const rest = url.trim().slice(prefix.length).split('#')[0];
  const [rawPath, query = ''] = rest.split('?');
  const parts = rawPath
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean)
    .map((part) => decodeURIComponent(part));

  const params: Record<string, string> = {};
  for (const pair of query.split('&')) {
    if (!pair) continue;
    const [key, value = ''] = pair.split('=');
    if (key) params[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, ' '));
  }

  if (parts[0] !== 'live') return null;

  if (parts.length === 1) {
    // /live opens the schedule, the useful landing page for a bare link.
    return { screen: 'live/schedule', path: '/live/schedule', liveId: null, params };
  }

  const second = parts[1];
  if (second === 'go') {
    return { screen: 'live/go', path: '/live/go', liveId: null, params };
  }
  if (second === 'schedule') {
    return { screen: 'live/schedule', path: '/live/schedule', liveId: null, params };
  }
  if (second === 'archive') {
    return { screen: 'live/archive', path: '/live/archive', liveId: null, params };
  }

  const liveId = second;
  if (parts[2] === 'comments') {
    return {
      screen: 'live/comments',
      path: `/live/${encodeURIComponent(liveId)}/comments`,
      liveId,
      params,
    };
  }
  if (parts[2] === 'gifts') {
    return {
      screen: 'live/gifts',
      path: `/live/${encodeURIComponent(liveId)}/gifts`,
      liveId,
      params,
    };
  }
  return {
    screen: 'live/watch',
    path: `/live/${encodeURIComponent(liveId)}`,
    liveId,
    params,
  };
}

/** The links the brief says must work, for a test or a docs page. */
export const REQUIRED_LIVE_LINKS: { label: string; url: string }[] = [
  { label: 'Go live', url: `${APP_SCHEME}live/go` },
  { label: 'Watch live', url: `${APP_SCHEME}live/123` },
  { label: 'Live comments', url: `${APP_SCHEME}live/123/comments` },
  { label: 'Live gifts', url: `${APP_SCHEME}live/123/gifts` },
  { label: 'Schedule a live', url: `${APP_SCHEME}live/schedule` },
  { label: 'Live archive', url: `${APP_SCHEME}live/archive` },
  { label: 'Watch live on the web', url: `${INSTAGRAM_DOMAIN}/live/123` },
];
