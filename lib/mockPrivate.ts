/**
 * Private account fixtures and small pure helpers.
 *
 * The account flags live in `store/profileStore.ts` (`ProfileUser.isPrivate`)
 * and the follow graph lives in `following`. This file only holds the demo
 * values and the shape of a follow request, so a screen can type its props
 * without importing a store.
 *
 * Demo state:
 *   - `theo_wanders` is private and the signed-in account does not follow him,
 *     so /profile/theo_wanders always shows the locked view.
 *   - No outgoing request is sent at first; the Follow button is tappable.
 */
import type { AppNotification } from '@/lib/notificationData';
import type { ProfileUser } from '@/lib/profileData';

/** One row in Follow Requests. */
export type PrivateRequest = {
  id: string;
  username: string;
  name: string;
  avatarUrl: string;
  /** ISO time the request arrived. */
  requestedAt: string;
  isVerified: boolean;
  /** "Follows you", "2 mutual friends"; shown under the name. */
  subtitle?: string;
};

/** What GET /users/:username returns for the lock header. */
export type PrivateProfileMeta = {
  username: string;
  isPrivate: boolean;
  isFollowing: boolean;
  hasRequested: boolean;
  followersCount: number;
  followingCount: number;
  /** `—` for a non-follower of a private account. */
  postsCount: number | '—';
};

/** Accounts that start private in the demo. */
export const DEMO_PRIVATE_ACCOUNTS = ['theo_wanders'];

/** Outgoing requests that start pending (empty, so Follow is the first action). */
export const DEMO_SENT_REQUESTS: string[] = [];

/** Request ids used by the deep link demo: /notifications/follow-requests/:id. */
export const DEMO_REQUEST_IDS = ['fr-jordan', 'fr-kai'];

/** Copy shown when the account is locked. */
export const LOCKED_TITLE = 'This Account is Private';
export const LOCKED_BODY = 'Follow to see their photos and videos.';
export const FOLLOW_TO_SEE_FOLLOWERS = 'Follow to see followers';
export const PRIVATE_POST_TITLE = 'This post is from a private account';
export const PRIVATE_STORY_TITLE = 'This story is from a private account';
export const BLOCKED_TITLE = 'User not found';

/** Name, photo and tick for a request row, from the profile store. */
export function toPrivateRequest(
  row: Pick<AppNotification, 'id' | 'at'> & { username?: string; actor?: string },
  user: ProfileUser | undefined
): PrivateRequest {
  const username = row.username ?? row.actor ?? '';
  return {
    id: row.id,
    username,
    name: user?.displayName ?? username.replace(/[._]/g, ' '),
    avatarUrl: user?.avatar ?? `https://i.pravatar.cc/120?u=${encodeURIComponent(username)}`,
    requestedAt: row.at,
    isVerified: Boolean(user?.isVerified),
  };
}

/** "Requested" is only true while the request is pending. */
export function isRequestPending(requested: string[], username: string): boolean {
  return requested.includes(username);
}

/**
 * The one privacy rule, in words:
 *   - your own profile is always visible;
 *   - a public account is visible;
 *   - a private account is visible only when you follow it;
 *   - a blocked account is not visible at all.
 */
export function canViewPrivateProfile(input: {
  me: string;
  username: string;
  isPrivate: boolean;
  isBlocked: boolean;
  isFollowing: boolean;
}): boolean {
  if (input.username === input.me) return true;
  if (input.isBlocked) return false;
  if (!input.isPrivate) return true;
  return input.isFollowing;
}
