/**
 * Direct messages: data shapes and demo content.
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
  | 'post'
  | 'reel'
  | 'story'
  | 'location'
  | 'profile'
  | 'call'
  | 'link';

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
  starred?: boolean;
  forwarded?: boolean;
  /** Pinned inside the conversation (not the same as a pinned thread). */
  pinned?: boolean;
};

export type DmTheme = 'default' | 'midnight' | 'sunset' | 'mint' | 'love';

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
  muted: boolean;
  archived: boolean;
  /** Waiting for the receiver to accept the message request. */
  request: boolean;
  /** A request the receiver hid. It stays out of the main list. */
  hiddenRequest: boolean;
  blocked: boolean;
  theme: DmTheme;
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

export const DM_THEMES: { key: DmTheme; name: string; bubble: string; text: string }[] = [
  { key: 'default', name: 'Default', bubble: '#3797F0', text: '#FFFFFF' },
  { key: 'midnight', name: 'Midnight', bubble: '#1F2A44', text: '#FFFFFF' },
  { key: 'sunset', name: 'Sunset', bubble: '#F27A5E', text: '#FFFFFF' },
  { key: 'mint', name: 'Mint', bubble: '#3FB68B', text: '#FFFFFF' },
  { key: 'love', name: 'Love', bubble: '#E0527E', text: '#FFFFFF' },
];

export const DEFAULT_DM_SETTINGS: DmSettings = {
  whoCanMessage: 'everyone',
  whoCanAddToGroups: 'everyone',
  messageRequests: true,
  readReceipts: true,
  activityStatus: true,
  typingIndicator: true,
  whoCanCall: 'everyone',
  autoDownload: 'wifi',
  filterUnknown: true,
  hiddenWords: ['crypto', 'loan offer', 'giveaway'],
};

/** Who is online right now. A presence service replaces this later. */
export const DM_ONLINE = ['jordan_hikes', 'maya.films', 'lina_bakes'];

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

export const DEMO_THREADS: DmThread[] = [
  {
    id: 'dm-jordan',
    kind: 'direct',
    members: ['alex_travels', 'jordan_hikes'],
    createdAt: '2026-11-02T09:00:00.000Z',
    lastActivity: '2026-12-09T08:41:00.000Z',
    unread: 0,
    pinned: true,
    muted: false,
    archived: false,
    request: false,
    hiddenRequest: false,
    blocked: false,
    theme: 'default',
    lastReadAt: '2026-12-09T08:40:00.000Z',
  },
  {
    id: 'dm-lina',
    kind: 'direct',
    members: ['alex_travels', 'lina_bakes'],
    createdAt: '2026-11-14T10:00:00.000Z',
    lastActivity: '2026-12-09T07:58:00.000Z',
    unread: 2,
    pinned: false,
    muted: false,
    archived: false,
    request: false,
    hiddenRequest: false,
    blocked: false,
    theme: 'sunset',
    lastReadAt: '2026-12-08T19:10:00.000Z',
  },
  {
    id: 'dm-kyoto',
    kind: 'group',
    title: 'Kyoto crew',
    members: ['alex_travels', 'maya.films', 'theo_wanders'],
    createdBy: 'maya.films',
    createdAt: '2026-11-20T12:00:00.000Z',
    lastActivity: '2026-12-08T22:15:00.000Z',
    unread: 1,
    pinned: false,
    muted: false,
    archived: false,
    request: false,
    hiddenRequest: false,
    blocked: false,
    theme: 'midnight',
    lastReadAt: '2026-12-08T21:00:00.000Z',
  },
  {
    id: 'dm-theo',
    kind: 'direct',
    members: ['alex_travels', 'theo_wanders'],
    createdAt: '2026-12-08T17:20:00.000Z',
    lastActivity: '2026-12-08T17:24:00.000Z',
    unread: 2,
    pinned: false,
    muted: false,
    archived: false,
    request: true,
    hiddenRequest: false,
    blocked: false,
    theme: 'default',
  },
  {
    id: 'dm-nora',
    kind: 'direct',
    members: ['alex_travels', 'nora_shoots'],
    createdAt: '2026-11-30T08:00:00.000Z',
    lastActivity: '2026-12-06T15:40:00.000Z',
    unread: 0,
    pinned: false,
    muted: false,
    archived: false,
    request: false,
    hiddenRequest: false,
    blocked: false,
    theme: 'love',
    lastReadAt: '2026-12-06T15:41:00.000Z',
  },
  {
    id: 'dm-maya',
    kind: 'direct',
    members: ['alex_travels', 'maya.films'],
    createdAt: '2026-11-18T09:00:00.000Z',
    lastActivity: '2026-12-05T13:05:00.000Z',
    unread: 0,
    pinned: false,
    muted: true,
    archived: false,
    request: false,
    hiddenRequest: false,
    blocked: false,
    theme: 'default',
    lastReadAt: '2026-12-05T13:06:00.000Z',
  },
  {
    id: 'dm-kai',
    kind: 'direct',
    members: ['alex_travels', 'kai_eats'],
    createdAt: '2026-12-04T20:00:00.000Z',
    lastActivity: '2026-12-04T20:02:00.000Z',
    unread: 1,
    pinned: false,
    muted: false,
    archived: false,
    request: true,
    hiddenRequest: true,
    blocked: false,
    theme: 'default',
  },
];

const alex = 'alex_travels';

export const DEMO_MESSAGES: Record<string, DmMessage[]> = {
  'dm-jordan': [
    message('dm-jordan', 'm-j1', 'jordan_hikes', '2026-12-09T08:10:00.000Z', {
      kind: 'text',
      text: 'Morning! Did you make it up to the ridge before sunrise?',
    }),
    message('dm-jordan', 'm-j2', alex, '2026-12-09T08:14:00.000Z', {
      kind: 'text',
      text: 'Barely. Fog the whole way, then it opened up right at the top.',
    }),
    message('dm-jordan', 'm-j3', alex, '2026-12-09T08:15:00.000Z', {
      kind: 'photo',
      media: photo('dm-ridge-sunrise'),
      text: 'Worth the 4am alarm.',
    }),
    message('dm-jordan', 'm-j4', 'jordan_hikes', '2026-12-09T08:21:00.000Z', {
      kind: 'text',
      text: 'That light 😍',
      reactions: { '❤️': [alex] },
    }),
    message('dm-jordan', 'm-j5', 'jordan_hikes', '2026-12-09T08:24:00.000Z', {
      kind: 'text',
      text: 'Sending you the trail map I used. Much easier than the one online.',
    }),
    message('dm-jordan', 'm-j6', alex, '2026-12-09T08:31:00.000Z', {
      kind: 'call',
      call: { type: 'audio', status: 'missed' },
    }),
    message('dm-jordan', 'm-j7', alex, '2026-12-09T08:33:00.000Z', {
      kind: 'text',
      text: 'Call me back when you are off the trail 👋',
    }),
    message('dm-jordan', 'm-j8', 'jordan_hikes', '2026-12-09T08:38:00.000Z', {
      kind: 'call',
      call: { type: 'audio', status: 'ended', durationMs: 252_000 },
      replyToId: 'm-j7',
    }),
    message('dm-jordan', 'm-j9', alex, '2026-12-09T08:39:00.000Z', {
      kind: 'text',
      text: 'Perfect. Next one I bring the coffee.',
    }),
    message('dm-jordan', 'm-j10', alex, '2026-12-09T08:40:00.000Z', {
      kind: 'post',
      postId: '201',
      text: 'This one still makes me want to go back.',
      status: 'delivered',
    }),
  ],
  'dm-lina': [
    message('dm-lina', 'm-l1', alex, '2026-12-08T18:55:00.000Z', {
      kind: 'text',
      text: 'Those look dangerous.',
    }),
    message('dm-lina', 'm-l2', 'lina_bakes', '2026-12-09T07:40:00.000Z', {
      kind: 'photo',
      media: photo('dm-cardamom-buns'),
    }),
    message('dm-lina', 'm-l3', 'lina_bakes', '2026-12-09T07:41:00.000Z', {
      kind: 'text',
      text: 'Cardamom buns round two. Come by before they disappear.',
    }),
    message('dm-lina', 'm-l4', 'lina_bakes', '2026-12-09T07:58:00.000Z', {
      kind: 'text',
      text: 'Bringing some to the studio later 🥐',
    }),
  ],
  'dm-kyoto': [
    message('dm-kyoto', 'm-k1', 'maya.films', '2026-12-08T19:02:00.000Z', {
      kind: 'text',
      text: 'Booked the machiya for the 14th to the 18th.',
    }),
    message('dm-kyoto', 'm-k2', 'theo_wanders', '2026-12-08T19:10:00.000Z', {
      kind: 'text',
      text: 'Adding the lantern walk to the list.',
    }),
    message('dm-kyoto', 'm-k3', 'maya.films', '2026-12-08T19:12:00.000Z', {
      kind: 'photo',
      media: photo('dm-machiya', 900, 600),
    }),
    message('dm-kyoto', 'm-k4', alex, '2026-12-08T19:30:00.000Z', {
      kind: 'text',
      text: 'I will handle the train passes for everyone.',
    }),
    message('dm-kyoto', 'm-k5', 'theo_wanders', '2026-12-08T21:50:00.000Z', {
      kind: 'text',
      text: 'Legend. I owe you a coffee at the station.',
      status: 'delivered',
    }),
    message('dm-kyoto', 'm-k6', 'maya.films', '2026-12-08T22:15:00.000Z', {
      kind: 'text',
      text: 'Bringing the 35mm. Portraits on the last night?',
      status: 'delivered',
    }),
  ],
  'dm-theo': [
    message('dm-theo', 'm-t1', 'theo_wanders', '2026-12-08T17:20:00.000Z', {
      kind: 'text',
      text: 'Hey Alex. Saw your Kyoto post, I am there next month too.',
    }),
    message('dm-theo', 'm-t2', 'theo_wanders', '2026-12-08T17:24:00.000Z', {
      kind: 'text',
      text: 'Any chance you still have that list of small towns?',
    }),
  ],
  'dm-nora': [
    message('dm-nora', 'm-n1', 'nora_shoots', '2026-12-06T15:30:00.000Z', {
      kind: 'text',
      text: 'The portraits are ready whenever you want them.',
    }),
    message('dm-nora', 'm-n2', alex, '2026-12-06T15:40:00.000Z', {
      kind: 'text',
      text: 'Cannot wait. Thursday?',
    }),
  ],
  'dm-maya': [
    message('dm-maya', 'm-m1', 'maya.films', '2026-12-05T13:05:00.000Z', {
      kind: 'reel',
      reelId: '458',
      text: 'This is the short I told you about.',
    }),
  ],
  'dm-kai': [
    message('dm-kai', 'm-kai1', 'kai_eats', '2026-12-04T20:02:00.000Z', {
      kind: 'text',
      text: 'Hi! We met at the night market. Sending you the bowl place I mentioned.',
    }),
  ],
};

export const DEMO_NOTES: DmNote[] = [
  { username: 'jordan_hikes', text: 'Trail at 6am', emoji: '🥾', updatedAt: '2026-12-09T06:00:00.000Z' },
  { username: 'lina_bakes', text: 'Buns out', emoji: '🥐', updatedAt: '2026-12-09T06:05:00.000Z' },
  { username: 'maya.films', text: 'Cutting room all day', emoji: '🎬', updatedAt: '2026-12-09T05:30:00.000Z' },
  { username: 'theo_wanders', text: 'Lisbon to Kyoto', emoji: '✈️', updatedAt: '2026-12-08T22:00:00.000Z' },
  { username: 'nora_shoots', text: 'Golden hour only', emoji: '🌤️', updatedAt: '2026-12-08T18:00:00.000Z' },
];

export const DEMO_RECENT_SEARCHES = ['jordan_hikes', 'kyoto crew', 'cardamom'];
