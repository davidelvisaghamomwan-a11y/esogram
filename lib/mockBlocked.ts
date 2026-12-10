/**
 * Blocked users — shapes and demo values.
 *
 * One source of truth for "who is blocked" stays `profileStore.blocked`
 * (usernames), because the feed, Explore, comments and notifications already
 * read it. This file adds the extra facts the Blocked accounts screen shows:
 * when the block happened, why, and whether it also unfollowed.
 *
 * Privacy rules encoded here:
 *   - You never see a blocked account's profile, posts, stories or reels.
 *   - They never see yours. To them the profile looks deleted ("User not found").
 *   - Blocking is silent: no notification, no hint on their side.
 *   - Unblocking does not restore a follow. They must follow again.
 */
export type BlockReason = 'Spam' | 'Harassment' | 'Other';

export type BlockedUser = {
  id: string;
  username: string;
  name: string;
  avatarUrl: string;
  /** ISO time of the block. The row prints "Blocked 2d ago". */
  blockedAt: string;
  reason: BlockReason;
  blockAndUnfollow: boolean;
};

/** Demo block records. `sam_surfs` is also in `DEMO_BLOCKED`. */
export const DEMO_BLOCKED_USERS: BlockedUser[] = [
  {
    id: 'block-sam-surfs',
    username: 'sam_surfs',
    name: 'Sam Rivera',
    avatarUrl: 'https://i.pravatar.cc/120?u=sam_surfs',
    blockedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    reason: 'Spam',
    blockAndUnfollow: true,
  },
];

/**
 * Demo accounts that blocked the signed-in user. Their profile, posts, stories
 * and DM show the same "User not found" state as a deleted account. Only this
 * demo list is local; the real check comes from GET /users/:username
 * (`hasBlockedMe`).
 */
export const DEMO_HAS_BLOCKED_ME = ['nora_shoots'];

/** A short label such as "2d ago", "3h ago" or "just now". */
export function blockedAgo(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'recently';
  const minutes = Math.max(0, Math.floor((now - then) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

/** The friendly copy used on every block confirmation. */
export const BLOCK_DESCRIPTION =
  "They won't be able to see your posts, stories, or find your account. They won't be notified.";

export const UNBLOCK_DESCRIPTION = "They'll be able to see your posts and follow you again.";

export const NOT_FOUND_TITLE = 'User not found';
export const NOT_FOUND_BODY = 'This user may have blocked you or deleted their account.';

export const BLOCK_DM_BANNER = 'You blocked this user';

/** Removes every entry whose username is no longer in the canonical list. */
export function syncEntries(entries: BlockedUser[], usernames: string[]): BlockedUser[] {
  const keep = new Set(usernames);
  return entries.filter((entry) => keep.has(entry.username));
}
