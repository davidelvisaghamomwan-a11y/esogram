/**
 * Blocked + Muted data.
 *
 * Blocked rows keep the existing `BlockedUser` shape from `lib/mockBlocked.ts`
 * so the old preview route and the new list read the same records.
 *
 * Muted rows are new. A mute is a set of independent switches, not one flag:
 * stories, posts, notes, messages and broadcast channels. The row subtitle is
 * built from the switches, exactly like Instagram.
 */
import {
  BLOCK_DESCRIPTION,
  DEMO_BLOCKED_USERS,
  UNBLOCK_DESCRIPTION,
  blockedAgo,
  type BlockReason,
  type BlockedUser,
} from '@/lib/mockBlocked';

export {
  BLOCK_DESCRIPTION,
  DEMO_BLOCKED_USERS,
  UNBLOCK_DESCRIPTION,
  blockedAgo,
  type BlockReason,
  type BlockedUser,
};

export type MuteKind = 'stories' | 'posts' | 'notes' | 'messages' | 'broadcast';

export type MuteFlags = {
  muteStory: boolean;
  mutePosts: boolean;
  muteNotes: boolean;
  muteMessages: boolean;
  /** Broadcast channels are a separate switch in the detail screen. */
  muteBroadcast: boolean;
};

export type MutedUser = MuteFlags & {
  id: string;
  username: string;
  name: string;
  avatarUrl: string;
  /** ISO time of the first mute. The row prints "Muted 2d ago". */
  mutedAt: string;
};

export const EMPTY_MUTE_FLAGS: MuteFlags = {
  muteStory: false,
  mutePosts: false,
  muteNotes: false,
  muteMessages: false,
  muteBroadcast: false,
};

/** The three tabs on the main Muted screen. */
export const MUTE_TABS = [
  { key: 'all', label: 'All' },
  { key: 'stories', label: 'Stories' },
  { key: 'posts', label: 'Posts' },
  { key: 'notes', label: 'Notes' },
] as const;

export type MuteTab = (typeof MUTE_TABS)[number]['key'];

export const MUTE_INFO =
  "Muted accounts still follow you and you still follow them, but you won't see their posts/stories. They won't know you muted them.";

export const MUTE_DETAIL_ROWS: Array<{
  key: MuteKind;
  flag: keyof MuteFlags;
  title: string;
  description: string;
}> = [
  {
    key: 'stories',
    flag: 'muteStory',
    title: 'Mute stories',
    description: "You won't see their stories",
  },
  {
    key: 'posts',
    flag: 'mutePosts',
    title: 'Mute posts',
    description: "You won't see their posts in Feed",
  },
  {
    key: 'notes',
    flag: 'muteNotes',
    title: 'Mute notes',
    description: "You won't see their notes in DM",
  },
  {
    key: 'messages',
    flag: 'muteMessages',
    title: 'Mute messages',
    description: "You won't get notifications for their DMs",
  },
  {
    key: 'broadcast',
    flag: 'muteBroadcast',
    title: 'Mute broadcast channel',
    description: "You won't get notifications from their broadcast channel",
  },
];

/** Demo muted accounts. All three exist in `DEMO_USERS`. */
export const DEMO_MUTED_USERS: MutedUser[] = [
  {
    id: 'mute-theo-wanders',
    username: 'theo_wanders',
    name: 'Theo Wanders',
    avatarUrl: 'https://i.pravatar.cc/120?u=theo_wanders',
    mutedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    muteStory: true,
    mutePosts: true,
    muteNotes: false,
    muteMessages: false,
    muteBroadcast: false,
  },
  {
    id: 'mute-lina-bakes',
    username: 'lina_bakes',
    name: 'Lina Bakes',
    avatarUrl: 'https://i.pravatar.cc/120?u=lina_bakes',
    mutedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    muteStory: true,
    mutePosts: false,
    muteNotes: false,
    muteMessages: false,
    muteBroadcast: false,
  },
  {
    id: 'mute-kai-eats',
    username: 'kai_eats',
    name: 'Kai Eats',
    avatarUrl: 'https://i.pravatar.cc/120?u=kai_eats',
    mutedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
    muteStory: false,
    mutePosts: true,
    muteNotes: true,
    muteMessages: false,
    muteBroadcast: false,
  },
];

/** "Muted stories, posts" — the row subtitle. */
export function muteSummary(user: MuteFlags): string {
  const labels: string[] = [];
  if (user.muteStory) labels.push('stories');
  if (user.mutePosts) labels.push('posts');
  if (user.muteNotes) labels.push('notes');
  if (user.muteMessages) labels.push('messages');
  if (user.muteBroadcast) labels.push('broadcast');
  if (labels.length === 0) return 'Muted';
  return `Muted ${labels.join(', ')}`;
}

export function mutedAgo(iso: string, now = Date.now()): string {
  return blockedAgo(iso, now);
}

export function hasAnyMute(user: MuteFlags): boolean {
  return (
    user.muteStory ||
    user.mutePosts ||
    user.muteNotes ||
    user.muteMessages ||
    user.muteBroadcast
  );
}

export function muteFlagsOf(user: MutedUser): MuteFlags {
  return {
    muteStory: user.muteStory,
    mutePosts: user.mutePosts,
    muteNotes: user.muteNotes,
    muteMessages: user.muteMessages,
    muteBroadcast: user.muteBroadcast,
  };
}

/** The API table, kept next to the data so the contract cannot drift. */
export const BLOCK_MUTE_ENDPOINTS = {
  blocked: '/blocked',
  block: (username: string) => `/block/${encodeURIComponent(username)}`,
  muted: '/muted',
  mute: (username: string) => `/mute/${encodeURIComponent(username)}`,
} as const;

/** A stable "2d ago" for the restricted demo row. */
export function restrictedAgo(username: string): string {
  if (username === 'sam_surfs') return '2d ago';
  return 'recently';
}
