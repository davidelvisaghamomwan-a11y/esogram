/**
 * Comments data: types, seeds, report reasons and the small helpers the
 * comment screens share.
 *
 * Fixtures only, so they live in `lib/` with the other mock data. Post ids match
 * `lib/profileData.ts` (123, 124, 201, 301) so a comment opens on a real post.
 */

export type Comment = {
  id: string;
  /** Post or reel the comment belongs to. */
  postId: string;
  /** null for a top-level comment; a comment id for a reply. */
  parentId: string | null;
  username: string;
  /** Author id when the row came from the Worker; lets profile prefetch match its key. */
  userId?: string;
  text: string;
  isVerified?: boolean;
  /** Profile fields from the Worker so remote commenters render at once. */
  avatarUrl?: string;
  displayName?: string;
  isAi?: boolean;
  /** ISO time. */
  createdAt: string;
  /** Usernames that liked it. The signed-in user can be one of them. */
  likedBy: string[];
  /** Total likes from the Worker; may be larger than `likedBy.length`. */
  likeCount?: number;
  /** True once the row came from the Worker comments table. */
  serverSynced?: boolean;
  pinned: boolean;
  /** Hidden from this user after a report or "Hide". */
  hidden: boolean;
  /** A report was sent for this comment. */
  reported: boolean;
};

export type CommentAudience = 'everyone' | 'followers' | 'nobody';

export type CommentSettings = {
  /** Turn Off Commenting: the composer is disabled for everyone. */
  disabled: boolean;
  allowFrom: CommentAudience;
  hideOffensive: boolean;
  filterReported: boolean;
};

export const DEFAULT_COMMENT_SETTINGS: CommentSettings = {
  disabled: false,
  allowFrom: 'everyone',
  hideOffensive: true,
  filterReported: true,
};

export type CommentSort = 'top' | 'newest';

export const COMMENT_REPORT_REASONS = [
  { value: 'hate', label: 'Hate speech', body: 'Attacks a person or group because of race, ethnicity, tribe, religion or identity.' },
  { value: 'bullying', label: 'Bullying', body: 'Targeted insults or humiliation of a person.' },
  { value: 'harassment', label: 'Harassment', body: 'Repeated or unwanted attacks on a person.' },
  { value: 'threats', label: 'Threats', body: 'Threats of violence or intimidation.' },
  { value: 'spam', label: 'Spam', body: 'Repeated ads, links or fake engagement.' },
  { value: 'other', label: 'Something else', body: 'Tell us what is wrong.' },
] as const;

export type CommentReportReason = (typeof COMMENT_REPORT_REASONS)[number]['value'];

/* -------------------------------------------------------------------------- */
/* Seeds                                                                      */
/* -------------------------------------------------------------------------- */

type Seed = {
  id: string;
  postId: string;
  parentId?: string | null;
  username: string;
  text: string;
  hoursAgo: number;
  likedBy?: string[];
  pinned?: boolean;
};

const SEEDS: Seed[] = [
  {
    id: 'cm-101',
    postId: '123',
    username: 'jordan_hikes',
    text: 'This light is unreal. Which lens did you use here? #traveltips',
    hoursAgo: 2,
    pinned: true,
    likedBy: ['alex_travels', 'lina_bakes', 'maya.films', 'theo_wanders'],
  },
  {
    id: 'cm-102',
    postId: '123',
    username: 'maya.films',
    text: 'Need the recipe for this grade. The blues are perfect.',
    hoursAgo: 3,
    likedBy: ['lina_bakes', 'sam_surfs'],
  },
  {
    id: 'cm-103',
    postId: '123',
    parentId: 'cm-102',
    username: 'alex_travels',
    text: 'Portra 400 preset, then I dropped the shadows a little. @jordan_hikes try it.',
    hoursAgo: 2,
    likedBy: ['maya.films'],
  },
  {
    id: 'cm-104',
    postId: '123',
    parentId: 'cm-102',
    username: 'lina_bakes',
    text: 'Same. I want this look on the bakery photos.',
    hoursAgo: 1,
    likedBy: [],
  },
  {
    id: 'cm-105',
    postId: '123',
    username: 'lina_bakes',
    text: 'Take me next time! I will bring cardamom buns 🥐',
    hoursAgo: 5,
    likedBy: ['alex_travels'],
  },
  {
    id: 'cm-106',
    postId: '123',
    parentId: 'cm-105',
    username: 'alex_travels',
    text: 'Deal. Sunrise on Sunday?',
    hoursAgo: 4,
    likedBy: ['lina_bakes'],
  },
  {
    id: 'cm-107',
    postId: '123',
    username: 'theo_wanders',
    text: 'Saved this for the route. Is the trail open in winter?',
    hoursAgo: 7,
    likedBy: [],
  },
  {
    id: 'cm-108',
    postId: '123',
    username: 'sam_surfs',
    text: 'The colours look like a film still. Well done 🔥 #photography',
    hoursAgo: 9,
    likedBy: ['maya.films', 'jordan_hikes'],
  },
  {
    id: 'cm-109',
    postId: '124',
    username: 'theo_wanders',
    text: 'Best hour of the day. Nothing beats this walk.',
    hoursAgo: 20,
    likedBy: ['alex_travels'],
  },
  {
    id: 'cm-110',
    postId: '124',
    username: 'jordan_hikes',
    text: 'Tag the trail for the rest of us!',
    hoursAgo: 18,
    likedBy: [],
  },
  {
    id: 'cm-111',
    postId: '201',
    username: 'alex_travels',
    text: 'That ridge is no joke. Take two litres of water.',
    hoursAgo: 30,
    likedBy: ['jordan_hikes', 'theo_wanders'],
  },
  {
    id: 'cm-112',
    postId: '201',
    parentId: 'cm-111',
    username: 'jordan_hikes',
    text: 'Learned that the hard way last summer.',
    hoursAgo: 28,
    likedBy: ['alex_travels'],
  },
  {
    id: 'cm-113',
    postId: '301',
    username: 'lina_bakes',
    text: 'This belongs on a gallery wall.',
    hoursAgo: 46,
    likedBy: ['maya.films'],
  },
];

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - Math.round(hours * 60 * 60 * 1000)).toISOString();
}

/** Every seed, ready for the store. */
export const SEED_COMMENTS: Comment[] = SEEDS.map((seed) => ({
  id: seed.id,
  postId: seed.postId,
  parentId: seed.parentId ?? null,
  username: seed.username,
  text: seed.text,
  createdAt: hoursAgoIso(seed.hoursAgo),
  likedBy: seed.likedBy ?? [],
  pinned: seed.pinned ?? false,
  hidden: false,
  reported: false,
}));

/* -------------------------------------------------------------------------- */
/* GIFs and stickers                                                          */
/* -------------------------------------------------------------------------- */

/**
 * A small GIF shelf. These are public Giphy files, checked to return 200, and
 * a comment stores the chosen one as `[gif:URL]`. `CommentText` turns that
 * token into a real image under the text, so a GIF comment looks like one.
 */
export const GIF_LIBRARY = [
  { id: 'gif-1', label: 'Reaction GIF', url: 'https://media.giphy.com/media/3o7TKSjRrfIPjeiVyM/giphy.gif' },
  { id: 'gif-2', label: 'Dance GIF', url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif' },
  { id: 'gif-3', label: 'Confused GIF', url: 'https://media.giphy.com/media/26ufdipQqU2lhNA4g/giphy.gif' },
  { id: 'gif-5', label: 'Celebrate GIF', url: 'https://media.giphy.com/media/3o7aCSPqXE5C6T8tBC/giphy.gif' },
  { id: 'gif-6', label: 'Love GIF', url: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/giphy.gif' },
  { id: 'gif-7', label: 'Laugh GIF', url: 'https://media.giphy.com/media/3o7btPCcdNniyf0ArS/giphy.gif' },
  { id: 'gif-8', label: 'Wow GIF', url: 'https://media.giphy.com/media/l0HlvtIPzPdt2usKs/giphy.gif' },
  { id: 'gif-9', label: 'Party GIF', url: 'https://media.giphy.com/media/3o6Zt6ML6BklcajjsA/giphy.gif' },
  { id: 'gif-10', label: 'Thumbs up GIF', url: 'https://media.giphy.com/media/26tOZ42Mg6pbTUPHW/giphy.gif' },
];

/** Large emoji used as stickers; the picker inserts them into the text. */
export const COMMENT_STICKERS = ['😂', '❤️', '🔥', '😍', '🙌', '👏', '😮', '🥳', '💯', '🤍', '✨', '🍕'];

/** Emoji keyboard rows. */
export const COMMENT_EMOJIS = [
  '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇',
  '🙂', '🙃', '😉', '😌', '😍', '🥰', '😘', '😗', '😙', '😚',
  '😋', '😛', '😝', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🥳',
  '😏', '😒', '😞', '😔', '😟', '😕', '🙁', '😣', '😖', '😫',
  '😢', '😭', '😤', '😠', '😡', '🤬', '🤯', '😳', '🥵', '🥶',
  '😱', '😨', '😰', '😥', '😓', '🤗', '🤔', '🤭', '🤫', '🤥',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💔', '❣️',
  '👍', '👎', '👌', '✌️', '🤞', '🤟', '🤘', '👏', '🙌', '🙏',
  '🔥', '✨', '💯', '🎉', '🎊', '🌹', '🍕', '☕', '🥐', '🏔️',
];

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/** "2h", "3d", "5w", "now". */
export function commentTimeAgo(iso: string): string {
  const seconds = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w`;
  return `${Math.floor(days / 30)}mo`;
}

export type TextPart = { text: string; kind: 'text' | 'mention' | 'hashtag' };

/**
 * Splits a comment into plain, @mention and #hashtag parts, so each one can be
 * a blue, tappable span without a rich-text library.
 */
export function parseCommentText(text: string): TextPart[] {
  const parts: TextPart[] = [];
  const pattern = /(@[a-zA-Z0-9._]+|#[a-zA-Z0-9_]+)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) parts.push({ text: text.slice(last, index), kind: 'text' });
    const token = match[0];
    parts.push({ text: token, kind: token.startsWith('@') ? 'mention' : 'hashtag' });
    last = index + token.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), kind: 'text' });
  return parts.filter((part) => part.text.length > 0);
}

/** "1,234" with a thin separator, as the header shows it. */
export function formatCount(count: number): string {
  return count.toLocaleString('en-US');
}

/** Total likes of a comment, including likes that came from other devices. */
export function commentLikeCount(comment: Pick<Comment, 'likedBy' | 'likeCount'>): number {
  return Math.max(0, comment.likeCount ?? comment.likedBy.length);
}

/** Compact like count: 12, 999, 1.2K, 3.4M. */
export function formatLikeCount(count: number): string {
  const value = Math.max(0, Number(count) || 0);
  if (value < 1000) return String(value);
  if (value < 1000000) return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return `${(value / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
}

/** The @query at the end of a draft, or null. Drives the mention list. */
export function activeMention(draft: string): string | null {
  const match = /(^|\s)@([a-zA-Z0-9._]{0,30})$/.exec(draft);
  return match ? match[2] : null;
}

/** Replaces the @query at the end with the chosen handle. */
export function insertMention(draft: string, username: string): string {
  const stripped = draft.replace(/(^|\s)@[a-zA-Z0-9._]{0,30}$/, (whole, space: string) => `${space}@${username} `);
  return stripped === draft ? `${draft}@${username} ` : stripped;
}

/**
 * Finds `[gif:URL]` and `[image:URI]` tokens, so the text renders as the words
 * plus the picture. A comment keeps one string, so the server needs no new
 * field. A picked photo uses a local `file://` or `blob:` URI, so the token
 * accepts any URI, not only https.
 */
export function splitGifTokens(text: string): {
  text: string;
  gifs: string[];
  images: string[];
} {
  const gifs: string[] = [];
  const images: string[] = [];
  const stripped = text
    .replace(/\[gif:([^\s\]]+)\]/g, (_whole, url: string) => {
      gifs.push(url);
      return '';
    })
    .replace(/\[image:([^\s\]]+)\]/g, (_whole, url: string) => {
      images.push(url);
      return '';
    });
  return { text: stripped.replace(/\s+/g, ' ').trim(), gifs, images };
}

/** True when a blocked word appears in the text. */
export function hasBlockedWord(text: string, blocked: string[]): boolean {
  const lower = text.toLowerCase();
  return blocked.some((word) => {
    const clean = word.trim().toLowerCase();
    return clean.length > 0 && lower.includes(clean);
  });
}
