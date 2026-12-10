/**
 * Mutual followers and Close Friends fixtures.
 *
 * The two lists are different:
 *   Mutual followers  derived from the one follow graph in `profileStore`
 *   Close Friends     a membership list owned by the signed-in account
 *
 * Membership stays in `store/settingsStore.ts` (`closeFriends`) because that
 * list existed before this feature. `store/closeFriendsStore.ts` is the only
 * action layer and adds the timestamps and API calls. This file holds the facts
 * the rows show, plus the small seeded lists other accounts use in the demo.
 */
import type { ProfileUser } from '@/lib/profileData';

export type MutualUser = {
  id: string;
  username: string;
  name: string;
  avatarUrl: string;
  isVerified: boolean;
  isFollowing: boolean;
  isRequested: boolean;
  mutualCount: number;
  mutualNames: string[];
  followedAt: string;
};

export type CloseFriend = {
  id: string;
  username: string;
  name: string;
  avatarUrl: string;
  isVerified: boolean;
  isFollowing: boolean;
  addedAt: string;
  isCloseFriend: true;
};

export type CloseFriendSuggestion = {
  id: string;
  username: string;
  name: string;
  avatarUrl: string;
  isVerified: boolean;
  reason: string;
  score: number;
};

const DAY = 86_400_000;

export function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * DAY).toISOString();
}

/** Seeded date for a member added on another day. */
export const CLOSE_FRIEND_ADDED_AT: Record<string, string> = {
  lina_bakes: daysAgoIso(2),
  'maya.films': daysAgoIso(11),
};

/**
 * Seeded membership for accounts other than the signed-in one.
 *
 * A device cannot read another account's private list. These rows exist only so
 * the demo can decide whether the signed-in account may see another person's
 * Close Friends story or badge. The list itself is never rendered.
 */
export const CLOSE_FRIENDS_BY_OWNER: Record<string, string[]> = {
  'maya.films': ['alex_travels', 'nora_shoots'],
  lina_bakes: ['alex_travels', 'kai_eats'],
  jordan_hikes: ['maya.films'],
  nora_shoots: ['maya.films'],
  theo_wanders: ['jordan_hikes'],
};

export const CLOSE_FRIEND_ENDPOINTS = {
  list: '/close-friends',
  add: (username: string) => `/close-friends/${encodeURIComponent(username)}`,
  remove: (username: string) => `/close-friends/${encodeURIComponent(username)}`,
  mutual: (username: string) =>
    `/users/${encodeURIComponent(username)}/mutual`,
  ownerList: (username: string) =>
    `/users/${encodeURIComponent(username)}/close-friends`,
} as const;

/** Usernames both accounts follow. This is the Mutual list. */
export function mutualHandles(
  me: string,
  other: string,
  following: Record<string, string[]>
): string[] {
  const mine = new Set(following[me] ?? []);
  return (following[other] ?? []).filter(
    (username) => username !== me && username !== other && mine.has(username)
  );
}

/**
 * Names under a mutual row: people I follow who also follow that row.
 * Falls back to the accounts both of us follow.
 */
export function mutualNamesFor(
  row: string,
  me: string,
  following: Record<string, string[]>
): string[] {
  const mine = following[me] ?? [];
  const peopleWhoFollowRow = Object.keys(following).filter(
    (username) =>
      username !== me &&
      username !== row &&
      (following[username] ?? []).includes(row) &&
      mine.includes(username)
  );
  if (peopleWhoFollowRow.length) return peopleWhoFollowRow;
  return mutualHandles(me, row, following);
}

export function formatMutualProof(names: string[], total: number): string {
  if (!names.length) return 'People you both know';
  const shown = names.slice(0, 2);
  const rest = Math.max(0, total - shown.length);
  return `Followed by ${shown.join(', ')}${rest ? ` + ${rest} others` : ''}`;
}

export function buildMutualUsers(input: {
  me: string;
  other: string;
  users: Record<string, ProfileUser>;
  following: Record<string, string[]>;
  requested: string[];
  blocked: string[];
}): MutualUser[] {
  const { me, other, users, following, requested, blocked } = input;
  return mutualHandles(me, other, following)
    .filter((username) => users[username] && !blocked.includes(username))
    .map((username) => {
      const user = users[username];
      const names = mutualNamesFor(username, me, following).filter(
        (item) => item !== username
      );
      return {
        id: user.id,
        username,
        name: user.displayName,
        avatarUrl: user.avatar,
        isVerified: Boolean(user.isVerified),
        isFollowing: (following[me] ?? []).includes(username),
        isRequested: requested.includes(username),
        mutualCount: names.length,
        mutualNames: names.slice(0, 2),
        followedAt: daysAgoIso(30 + username.length * 7),
      };
    });
}

export function buildCloseFriends(input: {
  usernames: string[];
  users: Record<string, ProfileUser>;
  following: Record<string, string[]>;
  me: string;
  addedAt: Record<string, string>;
}): CloseFriend[] {
  const { usernames, users, following, me, addedAt } = input;
  return usernames
    .filter((username) => users[username] && username !== me)
    .map((username) => {
      const user = users[username];
      return {
        id: user.id,
        username,
        name: user.displayName,
        avatarUrl: user.avatar,
        isVerified: Boolean(user.isVerified),
        isFollowing: (following[me] ?? []).includes(username),
        addedAt: addedAt[username] ?? CLOSE_FRIEND_ADDED_AT[username] ?? daysAgoIso(1),
        isCloseFriend: true as const,
      };
    })
    .sort((a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime());
}

/**
 * Suggestion order: the people you follow who interact most first. The demo
 * uses the feed weight from the follow fixtures, then the last interaction.
 */
export function buildCloseFriendSuggestions(input: {
  users: Record<string, ProfileUser>;
  following: Record<string, string[]>;
  me: string;
  members: string[];
  weights: Record<string, { feedWeight: number; lastInteractionAt: string }>;
}): CloseFriendSuggestion[] {
  const { users, following, me, members, weights } = input;
  return (following[me] ?? [])
    .filter((username) => users[username] && username !== me && !members.includes(username))
    .map((username) => {
      const user = users[username];
      const meta = weights[username];
      const score = meta?.feedWeight ?? 40;
      return {
        id: user.id,
        username,
        name: user.displayName,
        avatarUrl: user.avatar,
        isVerified: Boolean(user.isVerified),
        reason:
          score >= 80
            ? 'You interact with them often'
            : score >= 50
              ? 'You follow each other'
              : 'Someone you follow',
        score,
      };
    })
    .sort((a, b) => b.score - a.score);
}

export function isSeededCloseFriendOf(owner: string, viewer: string): boolean {
  if (owner === viewer) return false;
  return (CLOSE_FRIENDS_BY_OWNER[owner] ?? []).includes(viewer);
}

export function closeFriendTimeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.max(1, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  if (days < 30) return `${Math.floor(days / 7)}w`;
  return `${Math.floor(days / 30)}mo`;
}
