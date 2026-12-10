/**
 * Private account deep links.
 *
 * All six paths already exist as file routes:
 *
 *   /profile/:username                     app/profile/[username]/index.tsx
 *   /settings/privacy                      app/settings/privacy.tsx
 *   /notifications/follow-requests         app/notifications/follow-requests.tsx
 *   /notifications/follow-requests/:id     app/notifications/follow-requests/[requestId].tsx
 *   /settings/close-friends                app/settings/close-friends.tsx
 *   /settings/blocked                      app/settings/blocked.tsx
 *
 * The parser also accepts the full prefixes:
 *   instaclone://profile/theo_wanders
 *   https://instaclone.app/profile/theo_wanders
 *
 * A profile link is public to share. What it opens is not: a visitor who is not
 * a follower sees the lock, never the posts.
 */
const HOSTS = new Set(['instaclone.app', 'www.instaclone.app']);
const SCHEMES = new Set(['instaclone:', 'esogram:', 'exp:']);

export const PROFILE_BASE = 'https://instaclone.app/profile';

export type PrivateLink =
  | { screen: 'profile'; username: string; path: string }
  | { screen: 'privacy'; path: string }
  | { screen: 'requests'; path: string }
  | { screen: 'request'; requestId: string; path: string }
  | { screen: 'close-friends'; path: string }
  | { screen: 'blocked'; path: string };

/** Trim a full URL or a bare path down to its path segments. */
function segmentsOf(raw: string): string[] {
  let rest = raw.trim();

  if (/^https?:/i.test(rest)) {
    try {
      const url = new URL(rest);
      // Only our domain is a link into the app.
      if (!HOSTS.has(url.hostname)) return [];
      rest = url.pathname;
    } catch {
      return [];
    }
  } else {
    // `instaclone://profile/x` keeps the host as the first segment, because the
    // route is /profile/x and not /x.
    rest = rest.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
    if (rest.startsWith('instaclone.app/')) rest = rest.slice('instaclone.app/'.length);
  }

  return rest
    .split('?')[0]
    .split('#')[0]
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
}

/** Read one of the six private-account links, or null. */
export function parsePrivateLink(raw: string): PrivateLink | null {
  const parts = segmentsOf(raw);
  if (!parts.length) return null;

  if (parts[0] === 'profile' && parts[1]) {
    return {
      screen: 'profile',
      username: parts[1],
      path: `/profile/${encodeURIComponent(parts[1])}`,
    };
  }

  if (parts[0] === 'settings') {
    if (parts[1] === 'privacy') return { screen: 'privacy', path: '/settings/privacy' };
    if (parts[1] === 'close-friends') return { screen: 'close-friends', path: '/settings/close-friends' };
    if (parts[1] === 'blocked') return { screen: 'blocked', path: '/settings/blocked' };
    return null;
  }

  if (parts[0] === 'notifications' && parts[1] === 'follow-requests') {
    if (parts[2]) {
      return {
        screen: 'request',
        requestId: parts[2],
        path: `/notifications/follow-requests/${encodeURIComponent(parts[2])}`,
      };
    }
    return { screen: 'requests', path: '/notifications/follow-requests' };
  }

  return null;
}

export const buildProfileLink = (username: string) => `/profile/${encodeURIComponent(username)}`;
export const buildPrivacyLink = () => '/settings/privacy';
export const buildFollowRequestsLink = () => '/notifications/follow-requests';
export const buildRequestDetailLink = (requestId: string) =>
  `/notifications/follow-requests/${encodeURIComponent(requestId)}`;
export const buildCloseFriendsLink = () => '/settings/close-friends';
export const buildBlockedLink = () => '/settings/blocked';

/** https://instaclone.app/profile/theo_wanders — safe to share, shows the lock. */
export function shareProfileUrl(username: string): string {
  return `${PROFILE_BASE}/${encodeURIComponent(username)}`;
}

/** The line under the lock, and the two 403 lines used by post and story. */
export const PRIVATE_LINES = {
  lockedBody: 'Follow to see their photos and videos.',
  followers: 'Follow to see followers',
  post: 'This post is from a private account',
  story: 'This story is from a private account',
  requestSent: 'Follow request sent',
  cancelled: 'Follow request cancelled',
  privateOn: 'Your account is now private',
  privateOff: 'Your account is now public',
} as const;
