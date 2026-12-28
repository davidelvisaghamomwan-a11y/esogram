/**
 * The notification model and the demo rows the Activity list starts from.
 *
 * Every kind of activity Instagram shows is here, and each one carries the
 * route it opens. The rows sit in one place, like `lib/profileData.ts`, so a
 * screen never builds a row of its own. Real rows replace these when
 * `GET /api/notifications` answers; without that route the device keeps them.
 */

function parseStoredModerationReason(stored: unknown): { reason: string; note: string } {
  const value = String(stored ?? '');
  const index = value.indexOf('\n');
  if (index < 0) return { reason: value.trim(), note: '' };
  return { reason: value.slice(0, index).trim(), note: value.slice(index + 1).trim() };
}

function moderationNoticeText(kind: 'post' | 'reel' | 'story' | 'comment', reason: string, note: string): string {
  const cleanReason = reason.trim().replace(/\.+$/, '');
  const base = `Your ${kind} was removed: ${cleanReason}.`;
  return note ? `${base} ${note}` : base;
}

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type NotificationKind =
  | 'like'
  | 'like_reel'
  | 'comment'
  | 'comment_reply'
  | 'comment_like'
  | 'repost'
  | 'moderation_removed'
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
  actorName?: string;
  actorAvatar?: string;
  /** The phrase after the bold username: "liked your post". */
  text: string;
  /** Comment, message or system body. */
  detail?: string;
  at: string;
  read: boolean;
  postId?: string;
  /** Comment, reply or liked comment to highlight when the post opens. */
  commentId?: string;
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
  commentReplies: boolean;
  commentLikes: boolean;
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
  commentReplies: true,
  commentLikes: true,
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
    case 'comment_reply':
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

/* -------------------------------------------------------------------------- */
/* Worker rows                                                                */
/* -------------------------------------------------------------------------- */

/** One row from GET /api/notifications. */
export type NotificationRow = {
  id: string;
  type: string;
  post_id?: string | null;
  comment_id?: string | null;
  story_id?: string | null;
  thread_id?: string | null;
  moderation_reason?: string | null;
  moderation_content_type?: string | null;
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
  comment_reply: 'comment_reply',
  comment_like: 'comment_like',
  repost: 'repost',
  moderation_removed: 'moderation_removed',
  follow: 'follow',
  story_like: 'story_like',
  story_reply: 'story_reply',
  message: 'dm',
  message_request_accepted: 'dm',
  dm: 'dm',
};

/** Only these kinds can show in the list, a badge or an in-app toast. */
export const ALLOWED_NOTIFICATION_KINDS: NotificationKind[] = [
  'like',
  'like_reel',
  'comment',
  'comment_reply',
  'comment_like',
  'repost',
  'moderation_removed',
  'follow',
  'dm',
  'story_like',
  'story_reply',
];

export function isAllowedNotificationKind(kind: NotificationKind | string): boolean {
  return (ALLOWED_NOTIFICATION_KINDS as string[]).includes(String(kind));
}

const SERVER_TEXT: Partial<Record<NotificationKind, string>> = {
  like: 'liked your post',
  like_reel: 'liked your reel',
  comment: 'commented on your post',
  comment_reply: 'replied to your comment',
  comment_like: 'liked your comment',
  repost: 'reposted your post',
  moderation_removed: 'Your post was removed',
  follow: 'started following you',
  story_like: 'liked your story',
  story_reply: 'replied to your story',
  dm: 'sent you a message',
};

/** A Worker row as the Activity list and the badge read it; null when the row is outside the whitelist. */
export function notificationFromRow(row: NotificationRow): AppNotification | null {
  const type = String(row.type ?? '').toLowerCase();
  const kind = SERVER_KIND[type];
  if (!kind || !isAllowedNotificationKind(kind)) return null;
  let text = SERVER_TEXT[kind] ?? 'sent you an update';
  let detail: string | undefined;
  if (kind === 'moderation_removed') {
    const contentType = String(row.moderation_content_type ?? 'post').toLowerCase();
    const contentKind = contentType === 'reel' || contentType === 'story' || contentType === 'comment' ? contentType : 'post';
    const stored = parseStoredModerationReason(row.moderation_reason);
    text = stored.reason
      ? moderationNoticeText(contentKind, stored.reason, stored.note)
      : `Your ${contentKind} was removed`;
    detail = stored.note || stored.reason || undefined;
  }
  return {
    id: String(row.id),
    kind,
    actor: kind === 'moderation_removed' ? undefined : row.actor?.username || undefined,
    actorAvatar: kind === 'moderation_removed' ? undefined : row.actor?.avatar_url ?? undefined,
    text,
    detail,
    at: row.created_at,
    read: Boolean(row.read_at),
    postId: row.post_id ?? undefined,
    commentId: row.comment_id ?? undefined,
    storyId: row.story_id ?? undefined,
    threadId: row.thread_id ?? undefined,
    thumbnail: kind === 'moderation_removed' ? undefined : row.actor?.avatar_url ?? undefined,
  };
}

/** Builds the demo rows with fresh timestamps. */
export function seedNotifications(): AppNotification[] {
  return [];
}

export const SEED_FOLLOW_REQUESTS: FollowRequest[] = [];

/* -------------------------------------------------------------------------- */
/* Text + time                                                                */
/* -------------------------------------------------------------------------- */

export function actorName(notification: AppNotification): string {
  return notification.actorName ?? notification.actor ?? 'Esogram';
}

export function actorAvatar(notification: AppNotification): string {
  return notification.actorAvatar ?? '';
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
