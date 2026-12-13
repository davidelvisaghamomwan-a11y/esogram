/**
 * The notification model and the demo rows the Activity list starts from.
 *
 * Every kind of activity Instagram shows is here, and each one carries the
 * route it opens. The rows sit in one place, like `lib/profileData.ts`, so a
 * screen never builds a row of its own. Real rows replace these when
 * `GET /api/notifications` answers; without that route the device keeps them.
 */
import { DEMO_REELS, DEMO_USERS, DEMO_POSTS, DEMO_HIGHLIGHTS } from './profileData';

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type NotificationKind =
  | 'like'
  | 'like_reel'
  | 'comment'
  | 'comment_like'
  | 'follow'
  | 'follow_request'
  | 'follow_accepted'
  | 'mention_post'
  | 'mention_comment'
  | 'mention_story'
  | 'tag_post'
  | 'dm'
  | 'story_like'
  | 'story_reply'
  | 'reel_remix'
  | 'live'
  | 'suggested'
  | 'birthday'
  | 'memory'
  | 'system';

/** The six filter tabs. `all` is the default. */
export type NotificationFilter = 'all' | 'likes' | 'comments' | 'follows' | 'mentions' | 'dms';

export type AppNotification = {
  id: string;
  kind: NotificationKind;
  /** Username of the person who did it. Absent for system and memory rows. */
  actor?: string;
  actorAvatar?: string;
  /** The phrase after the bold username: "liked your post". */
  text: string;
  /** Comment, message or system body. */
  detail?: string;
  at: string;
  read: boolean;
  postId?: string;
  reelId?: string;
  threadId?: string;
  /** Story author for `/story?user=`. */
  storyUser?: string;
  /** Story id, so a like notification opens /story/:id/likes. */
  storyId?: string;
  /** 44x44 image on the right. */
  thumbnail?: string;
  /** Route for a row with no actor (system, memory). */
  systemTarget?: string;
  /** Username to follow, for the suggested row. */
  suggestedUser?: string;
};

export type FollowRequest = {
  id: string;
  username: string;
  at: string;
  /** "Followed by X + 2 others", shown under the name. */
  mutuals?: string;
};

export type NotificationSettingsState = {
  push: boolean;
  /** Likes is the one three-way setting, as on Instagram. */
  likes: 'on' | 'following' | 'off';
  comments: boolean;
  followers: boolean;
  followRequests: boolean;
  messages: boolean;
  story: boolean;
  live: boolean;
  suggested: boolean;
  email: boolean;
  emailFrequency: 'daily' | 'weekly';
  sound: boolean;
  soundName: string;
  vibration: boolean;
  quietHours: boolean;
  quietFrom: string;
  quietTo: string;
  badge: boolean;
};

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettingsState = {
  push: true,
  likes: 'on',
  comments: true,
  followers: true,
  followRequests: true,
  messages: true,
  story: true,
  live: true,
  suggested: true,
  email: false,
  emailFrequency: 'weekly',
  sound: true,
  soundName: 'Default',
  vibration: true,
  quietHours: false,
  quietFrom: '22:00',
  quietTo: '07:00',
  badge: true,
};

/** Which tab a kind belongs to. `all` is always shown. */
export function filterForKind(kind: NotificationKind): NotificationFilter | 'all' {
  switch (kind) {
    case 'like':
    case 'like_reel':
    case 'comment_like':
    case 'story_like':
      return 'likes';
    case 'comment':
      return 'comments';
    case 'follow':
    case 'follow_request':
    case 'follow_accepted':
    case 'suggested':
    case 'birthday':
      return 'follows';
    case 'mention_post':
    case 'mention_comment':
    case 'mention_story':
    case 'tag_post':
    case 'reel_remix':
      return 'mentions';
    case 'dm':
    case 'story_reply':
      return 'dms';
    default:
      return 'all';
  }
}

export const NOTIFICATION_TABS: { id: NotificationFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'likes', label: 'Likes' },
  { id: 'comments', label: 'Comments' },
  { id: 'follows', label: 'Follows' },
  { id: 'mentions', label: 'Mentions' },
  { id: 'dms', label: 'Messages' },
];

/* -------------------------------------------------------------------------- */
/* Demo rows                                                                  */
/* -------------------------------------------------------------------------- */

const postImage = (id: string) => DEMO_POSTS.find((post) => post.id === id)?.image ?? '';
const storyImage = (highlightId: string, index = 0) =>
  DEMO_HIGHLIGHTS.find((item) => item.id === highlightId)?.stories[index]?.image ?? '';

/** Minutes before "now", so the sections never go stale on a demo device. */
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

type Seed = Omit<AppNotification, 'at' | 'read'> & { minutes: number; unread?: boolean };

const SEEDS: Seed[] = [
  // ---- Today: one row of every common kind, newest first -------------------
  {
    id: 'n-like-1',
    kind: 'like',
    actor: 'jordan_hikes',
    text: 'liked your post',
    postId: '123',
    thumbnail: postImage('123'),
    minutes: 2,
    unread: true,
  },
  {
    id: 'n-comment-1',
    kind: 'comment',
    actor: 'maya.films',
    text: 'commented: “Nice!”',
    detail: 'This light is unreal. What film stock is this?',
    postId: '123',
    thumbnail: postImage('123'),
    minutes: 18,
    unread: true,
  },
  {
    id: 'n-like-reel-1',
    kind: 'like_reel',
    actor: 'nora_shoots',
    text: 'liked your reel',
    reelId: '456',
    thumbnail: DEMO_REELS[0]?.image,
    minutes: 63,
    unread: true,
  },
  {
    id: 'n-follow-1',
    kind: 'follow',
    actor: 'theo_wanders',
    text: 'started following you',
    minutes: 122,
    unread: true,
  },
  {
    id: 'n-dm-1',
    kind: 'dm',
    actor: 'lina_bakes',
    text: 'sent you a message',
    detail: 'Are you free for coffee on Saturday?',
    threadId: 'dm-lina',
    minutes: 184,
    unread: true,
  },
  {
    id: 'n-follow-request-1',
    kind: 'follow_request',
    actor: 'kai_eats',
    text: 'requested to follow you',
    minutes: 231,
    unread: true,
  },
  {
    id: 'n-follow-accepted-1',
    kind: 'follow_accepted',
    actor: 'maya.films',
    text: 'accepted your follow request',
    minutes: 419,
    unread: true,
  },
  {
    id: 'n-mention-story-1',
    kind: 'mention_story',
    actor: 'theo_wanders',
    text: 'mentioned you in their story',
    storyUser: 'theo_wanders',
    thumbnail: storyImage('travel', 2),
    minutes: 262,
  },
  {
    id: 'n-tag-1',
    kind: 'tag_post',
    actor: 'nora_shoots',
    text: 'tagged you in a post',
    postId: '302',
    thumbnail: postImage('302'),
    minutes: 310,
  },

  // ---- Yesterday -----------------------------------------------------------
  {
    id: 'n-comment-like-1',
    kind: 'comment_like',
    actor: 'jordan_hikes',
    text: 'liked your comment',
    detail: '“That ridge is no joke.”',
    postId: '201',
    thumbnail: postImage('201'),
    minutes: 25 * 60 + 20,
  },
  {
    id: 'n-mention-post-1',
    kind: 'mention_post',
    actor: 'maya.films',
    text: 'mentioned you in a post',
    postId: '301',
    thumbnail: postImage('301'),
    minutes: 27 * 60,
  },
  {
    id: 'n-story-like-1',
    kind: 'story_like',
    actor: 'lina_bakes',
    text: 'liked your story',
    storyUser: 'alex_travels',
    thumbnail: storyImage('food', 0),
    minutes: 29 * 60 + 40,
  },
  {
    id: 'n-live-1',
    kind: 'live',
    actor: 'sam_surfs',
    text: 'is live',
    minutes: 32 * 60,
  },
  {
    id: 'n-suggested-1',
    kind: 'suggested',
    // "lina_bakes started following @kai_eats" with a Follow button for kai.
    actor: 'lina_bakes',
    text: 'started following',
    detail: 'Followed by lina_bakes + 2 others',
    suggestedUser: 'kai_eats',
    minutes: 34 * 60,
  },

  // ---- This week -----------------------------------------------------------
  {
    id: 'n-mention-comment-1',
    kind: 'mention_comment',
    actor: 'jordan_hikes',
    text: 'mentioned you in a comment',
    detail: '@alex_travels you need to see this trail.',
    postId: '125',
    thumbnail: postImage('125'),
    minutes: 3 * 24 * 60,
  },
  {
    id: 'n-story-reply-1',
    kind: 'story_reply',
    actor: 'nora_shoots',
    text: 'replied to your story',
    detail: 'Where was this? Adding it to my list.',
    threadId: 'dm-nora',
    minutes: 4 * 24 * 60,
  },
  {
    id: 'n-remix-1',
    kind: 'reel_remix',
    actor: 'maya.films',
    text: 'remixed your reel',
    reelId: '458',
    thumbnail: DEMO_REELS[2]?.image,
    minutes: 5 * 24 * 60,
  },
  {
    id: 'n-birthday-1',
    kind: 'birthday',
    actor: 'lina_bakes',
    text: 'has a birthday today',
    minutes: 6 * 24 * 60,
  },
  {
    id: 'n-memory-1',
    kind: 'memory',
    text: 'Your memory from 1 year ago',
    postId: '128',
    thumbnail: postImage('128'),
    minutes: 6 * 24 * 60 + 40,
  },

  // ---- This month ----------------------------------------------------------
  {
    id: 'n-system-1',
    kind: 'system',
    text: 'Your password was changed',
    detail: 'If this was not you, secure your account now.',
    systemTarget: '/settings/privacy',
    minutes: 8 * 24 * 60,
  },
];

/* -------------------------------------------------------------------------- */
/* Worker rows                                                                */
/* -------------------------------------------------------------------------- */

/** One row from GET /api/notifications. */
export type NotificationRow = {
  id: string;
  type: string;
  post_id?: string | null;
  story_id?: string | null;
  post_thumbnail?: string | null;
  created_at: string;
  read_at?: string | null;
  actor?: { username?: string; avatar_url?: string | null } | null;
};

const SERVER_KIND: Record<string, NotificationKind> = {
  like: 'like',
  reel_like: 'like_reel',
  like_reel: 'like_reel',
  comment: 'comment',
  comment_like: 'comment_like',
  follow: 'follow',
  follow_request: 'follow_request',
  follow_accepted: 'follow_accepted',
  mention: 'mention_post',
  tag: 'tag_post',
  story_mention: 'mention_story',
  caption_mention: 'mention_post',
  comment_mention: 'mention_comment',
  story_like: 'story_like',
  story_reply: 'story_reply',
  reel_remix: 'reel_remix',
  live: 'live',
  dm: 'dm',
};

const SERVER_TEXT: Partial<Record<NotificationKind, string>> = {
  like: 'liked your post',
  like_reel: 'liked your reel',
  comment: 'commented on your post',
  comment_like: 'liked your comment',
  follow: 'started following you',
  follow_request: 'asked to follow you',
  follow_accepted: 'accepted your follow request',
  mention_post: 'mentioned you',
  mention_story: 'mentioned you in their story',
  tag_post: 'tagged you in a post',
  story_like: 'liked your story',
  story_reply: 'replied to your story',
  reel_remix: 'used your reel',
  live: 'went live',
  dm: 'sent you a message',
};

/** A Worker row as the Activity list and the badge read it. */
export function notificationFromRow(row: NotificationRow): AppNotification {
  const type = String(row.type ?? '').toLowerCase();
  const kind = SERVER_KIND[type] ?? 'system';
  const appealText = type === 'appeal_approved' ? 'Your content appeal was approved'
    : type === 'appeal_rejected' ? 'Your content appeal was not approved' : undefined;
  return {
    id: String(row.id),
    kind,
    actor: appealText ? undefined : row.actor?.username || undefined,
    actorAvatar: appealText ? undefined : row.actor?.avatar_url ?? undefined,
    text: appealText ?? (type === 'caption_mention' ? 'mentioned you in their caption' : type === 'comment_mention' ? 'mentioned you in a comment' : SERVER_TEXT[kind]) ?? 'sent you an update',
    systemTarget: appealText ? '/settings/appeal' : undefined,
    at: row.created_at,
    read: Boolean(row.read_at),
    postId: row.post_id ?? undefined,
    storyId: row.story_id ?? undefined,
    thumbnail: ['tag', 'story_mention', 'caption_mention'].includes(type) ? row.post_thumbnail ?? undefined : row.actor?.avatar_url ?? undefined,
  };
}

/** Builds the demo rows with fresh timestamps. */
export function seedNotifications(): AppNotification[] {
  return SEEDS.map((seed) => {
    const { minutes, unread, ...row } = seed;
    return { ...row, at: ago(minutes), read: !unread };
  });
}

export const SEED_FOLLOW_REQUESTS: FollowRequest[] = [
  {
    id: 'fr-kai',
    username: 'kai_eats',
    at: ago(231),
    mutuals: 'Followed by lina_bakes + 2 others',
  },
  {
    id: 'fr-sam',
    username: 'sam_surfs',
    at: ago(26 * 60),
    mutuals: 'Followed by jordan_hikes',
  },
  {
    id: 'fr-nora',
    username: 'nora_shoots',
    at: ago(3 * 24 * 60),
    mutuals: 'New to Instagram',
  },
];

/* -------------------------------------------------------------------------- */
/* Text + time                                                                */
/* -------------------------------------------------------------------------- */

export function actorName(notification: AppNotification): string {
  return notification.actor ? DEMO_USERS[notification.actor]?.displayName ?? notification.actor : 'Instagram';
}

export function actorAvatar(notification: AppNotification): string {
  return notification.actorAvatar ?? (notification.actor ? DEMO_USERS[notification.actor]?.avatar ?? '' : '');
}

/** "2m", "1h", "2d" — short on purpose: the list must feel fresh. */
export function shortTimeAgo(iso: string): string {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return `${Math.floor(days / 7)}w`;
}

export type NotificationSection = 'Today' | 'Yesterday' | 'This Week' | 'This Month' | 'Earlier';

const SECTION_ORDER: NotificationSection[] = ['Today', 'Yesterday', 'This Week', 'This Month', 'Earlier'];

export function sectionFor(iso: string): NotificationSection {
  const date = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const time = date.getTime();
  if (time >= startOfToday) return 'Today';
  if (time >= startOfToday - 24 * 60 * 60 * 1000) return 'Yesterday';
  if (time >= startOfToday - 7 * 24 * 60 * 60 * 1000) return 'This Week';
  if (time >= startOfToday - 30 * 24 * 60 * 60 * 1000) return 'This Month';
  return 'Earlier';
}

export type NotificationGroup = { title: NotificationSection; data: AppNotification[] };

/** Groups rows into the five time sections, newest first, empty ones dropped. */
export function groupNotifications(rows: AppNotification[]): NotificationGroup[] {
  const map = new Map<NotificationSection, AppNotification[]>();
  for (const row of [...rows].sort((a, b) => (a.at < b.at ? 1 : -1))) {
    const section = sectionFor(row.at);
    const list = map.get(section) ?? [];
    list.push(row);
    map.set(section, list);
  }
  return SECTION_ORDER.filter((section) => map.has(section)).map((section) => ({
    title: section,
    data: map.get(section) ?? [],
  }));
}

/** The link a row shares or copies. */
export function notificationPreviewImage(notification: AppNotification): string | undefined {
  return notification.thumbnail;
}

/** A one-line description for the detail screen and the in-app toast. */
export function notificationSentence(notification: AppNotification): string {
  const actor = notification.actor ? `@${notification.actor}` : '';
  return `${actor ? `${actor} ` : ''}${notification.text}`.trim();
}
