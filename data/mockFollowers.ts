/**
 * Followers / following demo metadata.
 *
 * The follow graph itself stays in `store/profileStore.ts` and the pending
 * request list stays in `store/privateStore.ts`. This file adds only the extra
 * facts the lists show: when a follow started, the last interaction, how often
 * the account appears in the feed, mutual followers and close-friend state.
 *
 * It is fixture data, like `data/mockProfile.ts`, so every screen can run
 * without the Worker. `lib/followApi.ts` replaces these facts when the API is
 * available.
 */

import type { ProfileUser } from '@/lib/profileData';

export type FollowMode = 'followers' | 'following';

export type FollowCategory =
  | 'all'
  | 'least'
  | 'most'
  | 'close'
  | 'verified';

export type FollowSort = 'top' | 'recent';

export type FollowUser = {
  id: string;
  username: string;
  name: string;
  avatarUrl: string;
  /** A short job or tag, shown after the name: "Luna Design • Designer". */
  description?: string;
  isVerified: boolean;
  isFollowing: boolean;
  isFollower: boolean;
  isRequested: boolean;
  isCloseFriend: boolean;
  followedAt: string;
  mutualFollowers: string;
  lastInteractionAt: string;
  feedWeight: number;
};

export type FollowMeta = {
  followedAt: string;
  lastInteractionAt: string;
  /** 0-100. Higher means the account appears more often in the feed. */
  feedWeight: number;
  mutualFollowers: string;
  closeFriend: boolean;
};

export type FollowPreferences = {
  /** A private account can accept requests from everyone, or nobody. */
  allowFollowRequests: boolean;
  showSuggestedPeople: boolean;
  showFollowsYou: boolean;
};

export type FollowCategoryMeta = {
  id: FollowCategory;
  label: string;
  description: string;
  icon: string;
};

const DAY = 86_400_000;

function daysAgo(days: number): string {
  return new Date(Date.now() - days * DAY).toISOString();
}

/**
 * Seeded relationship facts. A missing account falls back to a neutral row in
 * `followMetaFor`, so a newly created profile still works.
 */
export const FOLLOW_META: Record<string, FollowMeta> = {
  jordan_hikes: {
    followedAt: daysAgo(420),
    lastInteractionAt: daysAgo(2),
    feedWeight: 94,
    mutualFollowers: 'Followed by maya.films + 2 others',
    closeFriend: false,
  },
  'maya.films': {
    followedAt: daysAgo(310),
    lastInteractionAt: daysAgo(1),
    feedWeight: 88,
    mutualFollowers: 'Follows you',
    closeFriend: true,
  },
  lina_bakes: {
    followedAt: daysAgo(180),
    lastInteractionAt: daysAgo(112),
    feedWeight: 52,
    mutualFollowers: 'Followed by jordan_hikes',
    closeFriend: true,
  },
  theo_wanders: {
    followedAt: daysAgo(140),
    lastInteractionAt: daysAgo(102),
    feedWeight: 34,
    mutualFollowers: 'Followed by jordan_hikes',
    closeFriend: false,
  },
  sam_surfs: {
    followedAt: daysAgo(95),
    lastInteractionAt: daysAgo(96),
    feedWeight: 29,
    mutualFollowers: 'Followed by jordan_hikes',
    closeFriend: false,
  },
  nora_shoots: {
    followedAt: daysAgo(70),
    lastInteractionAt: daysAgo(118),
    feedWeight: 18,
    mutualFollowers: 'Followed by maya.films',
    closeFriend: false,
  },
  kai_eats: {
    followedAt: daysAgo(31),
    lastInteractionAt: daysAgo(140),
    feedWeight: 12,
    mutualFollowers: 'Followed by lina_bakes',
    closeFriend: false,
  },
};

export const FOLLOW_CATEGORIES: FollowCategoryMeta[] = [
  {
    id: 'all',
    label: 'All',
    description: 'Everyone you follow',
    icon: 'people-outline',
  },
  {
    id: 'least',
    label: 'Least Interacted With',
    description: 'No likes or comments in the last 90 days',
    icon: 'time-outline',
  },
  {
    id: 'most',
    label: 'Most Shown in Feed',
    description: 'Accounts that appear most often in your feed',
    icon: 'trending-up-outline',
  },
  {
    id: 'close',
    label: 'Close Friends',
    description: 'The smaller list you share stories with',
    icon: 'star-outline',
  },
  {
    id: 'verified',
    label: 'Verified',
    description: 'Accounts with a blue tick',
    icon: 'checkmark-circle-outline',
  },
];

export const DEFAULT_FOLLOW_PREFERENCES: FollowPreferences = {
  allowFollowRequests: true,
  showSuggestedPeople: true,
  showFollowsYou: true,
};

/** A neutral row for an account that has no seeded metadata. */
export function followMetaFor(username: string): FollowMeta {
  return (
    FOLLOW_META[username] ?? {
      followedAt: daysAgo(7),
      lastInteractionAt: daysAgo(30),
      feedWeight: 50,
      mutualFollowers: '',
      closeFriend: false,
    }
  );
}

/** Builds the row model the list renders. */
export function toFollowUser(input: {
  user: ProfileUser;
  me: string;
  following: Record<string, string[]>;
  requested: string[];
  closeFriends: string[];
}): FollowUser {
  const { user, me, following, requested, closeFriends } = input;
  const meta = followMetaFor(user.username);
  const iFollow = (following[me] ?? []).includes(user.username);
  const followsMe = (following[user.username] ?? []).includes(me);
  return {
    id: user.id,
    username: user.username,
    name: user.displayName,
    avatarUrl: user.avatar,
    description: shortDescription(user.bio),
    isVerified: Boolean(user.isVerified),
    isFollowing: iFollow,
    isFollower: followsMe,
    isRequested: requested.includes(user.username),
    isCloseFriend: closeFriends.includes(user.username) || meta.closeFriend,
    followedAt: meta.followedAt,
    mutualFollowers: followsMe ? 'Follows you' : meta.mutualFollowers,
    lastInteractionAt: meta.lastInteractionAt,
    feedWeight: meta.feedWeight,
  };
}

/**
 * The first line of a bio, cut short: the row shows one grey line only.
 * An empty bio gives no description at all.
 */
export function shortDescription(bio: string | null | undefined): string | undefined {
  const line = String(bio ?? '').split(/[\n.]/)[0].trim();
  if (!line) return undefined;
  return line.length > 40 ? `${line.slice(0, 39).trimEnd()}…` : line;
}

export function daysBetween(iso: string, now = Date.now()): number {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 0;
  return Math.max(0, Math.floor((now - then) / DAY));
}

/** "2d", "3w", "4mo"; compact because the row is narrow. */
export function followTimeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  if (days < 35) return `${Math.floor(days / 7)}w`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}

export function compactFollowCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

export function matchesFollowCategory(
  row: FollowUser,
  category: FollowCategory
): boolean {
  if (category === 'all') return true;
  if (category === 'verified') return row.isVerified;
  if (category === 'close') return row.isCloseFriend;
  if (category === 'least') return daysBetween(row.lastInteractionAt) >= 90;
  return row.feedWeight >= 60;
}

export function sortFollowRows(rows: FollowUser[], sort: FollowSort): FollowUser[] {
  return [...rows].sort((a, b) => {
    if (sort === 'top') {
      if (a.isFollower !== b.isFollower) return a.isFollower ? -1 : 1;
      return b.feedWeight - a.feedWeight;
    }
    return new Date(b.followedAt).getTime() - new Date(a.followedAt).getTime();
  });
}

export const FOLLOWERS_PAGE_SIZE = 20;

/**
 * API route table. The screens are local-first; `lib/followApi.ts` calls these
 * paths when the Worker is configured.
 */
export const FOLLOW_ENDPOINTS = {
  followers: (username: string, page = 1) =>
    `/api/users/${encodeURIComponent(username)}/followers?page=${page}`,
  following: (username: string, page = 1) =>
    `/api/users/${encodeURIComponent(username)}/following?page=${page}`,
  follow: (username: string) => `/api/follow/${encodeURIComponent(username)}`,
  acceptRequest: (id: string) => `/api/follow/request/${encodeURIComponent(id)}/accept`,
  declineRequest: (id: string) => `/api/follow/request/${encodeURIComponent(id)}/decline`,
  removeFollower: (username: string) =>
    `/api/followers/${encodeURIComponent(username)}/remove`,
  categories: (username: string) =>
    `/api/users/${encodeURIComponent(username)}/following/categories`,
} as const;
