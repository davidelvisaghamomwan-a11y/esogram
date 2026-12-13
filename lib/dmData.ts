/**
 * Direct-message types, settings and empty legacy fixture exports.
 *
 * ## Why the Instagram DM screens look like they do
 *
 * The whole design removes work between "I want to say something" and "it is
 * sent":
 *
 * - The top bar is one line: back, the person, call and info. Nothing else
 *   competes with the conversation.
 * - Bubbles are 18 px rounded with a small tail on the bottom corner, so the
 *   eye can tell own from other in one glance. Own bubbles are Instagram blue
 *   (#3797F0) with white text, on the right; other bubbles are #EFEFEF (light)
 *   or #262626 (dark) with black/white text, on the left. Max width 75% keeps
 *   long messages readable.
 * - The time is 11 px grey under the last bubble of a group, not under every
 *   bubble. A seen avatar sits under the last message the other person read:
 *   one small photo says more than a "Seen" label.
 * - The composer is a floating pill, not a full-width bar. It looks light, and
 *   the three actions inside it (camera, photos, mic) are reachable with a
 *   thumb.
 * - The inbox opens with notes and stories: the fastest way to reply to
 *   someone is to tap their face, not to search for their name.
 * - Search sits at the top of the inbox because a DM is usually "find this
 *   person fast".
 * - Gaps: 4 px between bubbles from the same sender, 12 px between senders, so
 *   a burst of messages reads as one turn.
 *
 * ## Data
 *
 * The Worker already has `/api/threads` and `/api/threads/:id/messages`
 * (see docs/api-contract.md). Until the client is pointed at it, the screens
 * read `store/dmStore.ts`, which is seeded from this file. Every shape below
 * matches the fields the screens need, so swapping in `lib/api.ts` calls later
 * does not change the UI.
 *
 * Accounts come from `lib/profileData.ts`; this file never invents a person.
 */

/** What a message carries. */
export type DmMessageKind =
  | 'text'
  | 'photo'
  | 'video'
  | 'voice'
  /** Interactive cards: poll, question and quiz, keyed by `interactionId`. */
  | 'poll'
  | 'question'
  | 'quiz'
  /** A gift card, keyed by `interactionId` in `store/giftStore.ts`. */
  | 'gift'
  | 'post'
  | 'reel'
  | 'story'
  | 'location'
  | 'profile'
  | 'call'
  | 'link'
  | 'sticker'
  | 'gif'
  /** Vanish mode: the bubble counts down once the other person sees it. */
  | 'disappearing';

export type DmMessageStatus = 'sending' | 'sent' | 'delivered' | 'seen' | 'failed';

export type DmCallLog = {
  type: 'audio' | 'video' | 'group';
  status: 'ended' | 'missed' | 'declined';
  durationMs?: number;
  /** Still from the video call, shown in the chat card. */
  thumbnail?: string;
};

export type DmMessage = {
  id: string;
  threadId: string;
  /** Username of the sender. */
  senderId: string;
  kind: DmMessageKind;
  text?: string;
  /** Local file uri or remote URL for photo, video and voice. */
  media?: string;
  /** GIPHY MP4 for a `gif` message; empty means the GIF image. */
  gifMp4?: string;
  /** Voice length, or video length. */
  durationMs?: number;
  /** Shared post, reel or story. */
  postId?: string;
  reelId?: string;
  storyId?: string;
  /** Shared profile, or the person in a story reply. */
  username?: string;
  /** Shared location. */
  locationId?: string;
  locationName?: string;
  /** A logged audio or video call. */
  call?: DmCallLog;
  /** Poll, question or quiz id in `store/pollStore.ts`. */
  interactionId?: string;
  /** Quoted message. */
  replyToId?: string;
  /** A note that this message replies to. */
  noteRef?: { noteId: string; username: string; text: string };
  /** emoji -> usernames that picked it. One reaction per person. */
  reactions: Record<string, string[]>;
  status: DmMessageStatus;
  createdAt: string;
  editedAt?: string;
  /** "You unsent this message" placeholder. */
  deleted?: boolean;
  /** A centred system line: "Theme changed to Love", "Wallpaper changed". */
  system?: boolean;
  starred?: boolean;
  forwarded?: boolean;
  /** Pinned inside the conversation (not the same as a pinned thread). */
  pinned?: boolean;
  /** Disappearing messages: when this passes, the bubble is removed. */
  vanishAt?: string;
};

/** The ten chat themes. See `data/mockThemes.ts`. */
export type DmTheme =
  | 'default'
  | 'love'
  | 'ocean'
  | 'sunset'
  | 'candy'
  | 'forest'
  | 'dark'
  | 'mono'
  | 'tie-dye'
  | 'pride';

/**
 * Why a message request was filtered into Spam.
 *
 *   bulk             many messages in a short time
 *   suspicious_link  a link from an unknown account
 *   reported         other people already reported this account
 *   new_account      an account younger than a week, with a link
 */
export type SpamReason = 'bulk' | 'suspicious_link' | 'reported' | 'new_account' | 'none';

export type DmThread = {
  id: string;
  kind: 'direct' | 'group';
  /** Group name. A direct thread uses the other member's name. */
  title?: string;
  /** Group photo. Empty falls back to a stack of member avatars. */
  avatar?: string;
  /** Usernames, always including the signed-in account. */
  members: string[];
  createdBy?: string;
  createdAt: string;
  /** Sorted by this, pinned first, in the inbox. */
  lastActivity: string;
  unread: number;
  pinned: boolean;
  /** When the pin was added. The Pinned section sorts on this, newest first. */
  pinnedAt?: string;
  muted: boolean;
  /** End of a timed mute. Empty means "forever". */
  mutedUntil?: string;
  muteType?: 'forever' | '8h' | '1w' | '1y';
  archived: boolean;
  /** When it was archived, for the Archived list order. */
  archivedAt?: string;
  /** Waiting for the receiver to accept the message request. */
  request: boolean;
  /** A request the receiver hid. It stays out of the main list. */
  hiddenRequest: boolean;
  /** A request the spam filter moved to the Spam tab. It is never notified. */
  spam?: boolean;
  spamReason?: SpamReason;
  blocked: boolean;
  theme: DmTheme;
  /** Your own wallpaper, over the theme background. Never shared. */
  wallpaper?: import('@/data/mockThemes').WallpaperConfig;
  /** Your quick reaction in this chat; empty means the theme's suggestion. */
  quickEmoji?: string;
  /** Private name only you see. */
  nickname?: string;
  /** Time of the last read, for the unread divider. */
  lastReadAt?: string;
};

export type DmNote = {
  username: string;
  text: string;
  emoji: string;
  updatedAt: string;
};

export type DmSettings = {
  whoCanMessage: 'everyone' | 'following' | 'no_one';
  whoCanAddToGroups: 'everyone' | 'following';
  messageRequests: boolean;
  /** Show the collapsed Hidden Requests row at the bottom of Requests. */
  showHiddenRequests: boolean;
  /** New messages in an archived chat leave it archived (the default). */
  keepArchived: boolean;
  /** Show the Pinned section at the top of the inbox. */
  showPinned: boolean;
  /** Show the Archived row at the bottom of the inbox. */
  showArchived: boolean;
  /** Archive also mutes: no push for archived chats. */
  muteArchived: boolean;
  readReceipts: boolean;
  activityStatus: boolean;
  typingIndicator: boolean;
  /** Who may start an audio or video call. */
  whoCanCall: 'everyone' | 'following' | 'no_one';
  autoDownload: 'wifi' | 'cellular' | 'never';
  filterUnknown: boolean;
  hiddenWords: string[];
};

/** A thread plus the values the inbox needs, to keep screens simple. */
export type DmThreadSummary = {
  thread: DmThread;
  lastMessage?: DmMessage;
  /** Username on a direct thread. */
  other?: string;
  /** Display name: nickname, group title or the other username. */
  name: string;
  /** Preview text, already formatted for the row. */
  preview: string;
  /** True when the other person is online. */
  online: boolean;
};

const photo = (seed: string, width = 900, height = 900) =>
  `https://picsum.photos/seed/${encodeURIComponent(seed)}/${width}/${height}`;

export const DM_EMOJIS = ['❤️', '😂', '😮', '😢', '😡', '👍'] as const;

/** Name and own-bubble colour per theme, for the details screen. */
export const DM_THEMES: { key: DmTheme; name: string; bubble: string; text: string }[] = [
  { key: 'default', name: 'Default', bubble: '#3797F0', text: '#FFFFFF' },
  { key: 'love', name: 'Love', bubble: '#FF5C8A', text: '#FFFFFF' },
  { key: 'ocean', name: 'Ocean', bubble: '#007AFF', text: '#FFFFFF' },
  { key: 'sunset', name: 'Sunset', bubble: '#FF6B00', text: '#FFFFFF' },
  { key: 'candy', name: 'Candy', bubble: '#8E5CF7', text: '#FFFFFF' },
  { key: 'forest', name: 'Forest', bubble: '#1E8E5A', text: '#FFFFFF' },
  { key: 'dark', name: 'Dark', bubble: '#3797F0', text: '#FFFFFF' },
  { key: 'mono', name: 'Mono', bubble: '#111111', text: '#FFFFFF' },
  { key: 'tie-dye', name: 'Tie-Dye', bubble: '#7B61FF', text: '#FFFFFF' },
  { key: 'pride', name: 'Pride', bubble: '#E0245E', text: '#FFFFFF' },
];

export const DEFAULT_DM_SETTINGS: DmSettings = {
  whoCanMessage: 'everyone',
  whoCanAddToGroups: 'everyone',
  messageRequests: true,
  showHiddenRequests: true,
  keepArchived: true,
  showPinned: true,
  showArchived: true,
  muteArchived: true,
  readReceipts: true,
  activityStatus: true,
  typingIndicator: true,
  whoCanCall: 'everyone',
  autoDownload: 'wifi',
  filterUnknown: true,
  hiddenWords: ['crypto', 'loan offer', 'giveaway'],
};

/** Who is online right now. A presence service replaces this later. */
export const DM_ONLINE = [];

function message(
  threadId: string,
  id: string,
  senderId: string,
  createdAt: string,
  body: Omit<Partial<DmMessage>, 'id' | 'threadId' | 'senderId' | 'createdAt'> & {
    kind: DmMessageKind;
  }
): DmMessage {
  return {
    id,
    threadId,
    senderId,
    createdAt,
    reactions: {},
    status: 'seen',
    ...body,
  };
}

export const DEMO_THREADS: DmThread[] = [];

const alex = 'alex_travels';

export const DEMO_MESSAGES: Record<string, DmMessage[]> = {};

export const DEMO_NOTES: DmNote[] = [];

export const DEMO_RECENT_SEARCHES = [];
