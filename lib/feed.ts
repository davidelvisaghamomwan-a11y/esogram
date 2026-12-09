/**
 * Home feed data layer.
 *
 * Everything the home screen renders (stories, posts, likes, comments and
 * media) flows through this module so the UI never talks to a database
 * directly. It is shaped for the Cloudflare deployment:
 *
 *   - rows (posts, users, likes, comments, stories) come from D1 through the
 *     Worker's JSON API;
 *   - media is stored in R2 by key and served by the same Worker under
 *     `/media/<key>`, so `image_key` / `avatar_key` columns stay small.
 *
 * Point the app at the Worker with EXPO_PUBLIC_API_URL, e.g.
 *   EXPO_PUBLIC_API_URL=https://esogram-api.<account>.workers.dev
 *
 * Expected endpoints (all JSON, comments nested in the post):
 *   GET  /api/home?limit=10&cursor=<opaque>  -> { posts, stories, next_cursor }
 *   POST /api/posts/:id/like     { liked: boolean }
 *   POST /api/posts/:id/save     { saved: boolean }
 *   POST /api/posts/:id/comments { body: string } -> created comment row
 *
 * Without an API base URL (or when the Worker is unreachable) the screen falls
 * back to the bundled sample feed, so the home page keeps working offline.
 */

import { API_BASE_URL as API_BASE, isApiConfigured as isFeedApiConfigured } from './config';
import { loadSession } from './session';
import { getMediaAuthHeaders, setMediaAuthToken } from './media-auth';

export { isFeedApiConfigured };

/**
 * A bundled `require()` asset (a number on native, an `{ uri }` object on web)
 * or an absolute R2/Worker URL.
 */
export type MediaSource =
  | number
  | string
  | { uri: string; width?: number; height?: number; scale?: number; headers?: Record<string, string> };

export type FeedUser = {
  id: string;
  username: string;
  avatar: MediaSource;
};

export type FeedComment = {
  id: string;
  userId: string;
  username: string;
  text: string;
  createdAt: string;
};

export type PostMediaKind = 'image' | 'video';

/** One slide of a post: a photo or a video. */
export type PostMediaItem = {
  id: string;
  type: PostMediaKind;
  url: MediaSource;
  /** Poster frame for a video. */
  thumbnail?: MediaSource;
  width?: number;
  height?: number;
  /** Seconds, videos only. */
  duration?: number;
  altText?: string;
};

export type PostAudio = { id: string; name: string; artist: string };

/** An author can carry the blue check; plain feed users do not. */
export type FeedAuthor = FeedUser & { isVerified?: boolean };

export type FeedPost = {
  id: string;
  author: FeedAuthor;
  /** Every photo and video in order. One item is a single post, more is a carousel. */
  media: PostMediaItem[];
  caption: string;
  tags: string[];
  mentions?: string[];
  collaborators?: string[];
  taggedUsers?: string[];
  createdAt: string;
  likes: number;
  /** Name shown in “Liked by …”. */
  likedBy?: string;
  likedByMe: boolean;
  savedByMe: boolean;
  comments: FeedComment[];
  /** Optional place tag shown under the author name. */
  location?: string;
  isSponsored?: boolean;
  audio?: PostAudio;
  /** The first photo or poster frame, kept for grids and thumbnails. */
  image?: MediaSource;
};

/** The editor's notes behind a story: what it shows and where it came from. */
export type StoryContext = {
  badge: string;
  headline: string;
  summary: string;
  facts: string[];
  source: string;
  sourceUrl: string;
  publishedAt: string;
  location?: string;
};

export type FeedStory = {
  id: string;
  author: FeedUser;
  /** Full-bleed story photo; falls back to the author avatar when absent. */
  image?: MediaSource;
  context?: StoryContext;
  /** Stories expire; the Worker only returns unexpired rows. */
  createdAt: string;
  expiresAt: string;
  seen: boolean;
  isMine: boolean;
};

export type FeedPage = {
  posts: FeedPost[];
  stories: FeedStory[];
  cursor: string | null;
  source: 'd1' | 'sample';
};

/* -------------------------------------------------------------------------- */
/* D1 row shapes as returned by the Worker                                    */
/* -------------------------------------------------------------------------- */

type PostRow = {
  id: string;
  user_id: string;
  username: string;
  avatar_key: string | null;
  image_key: string;
  poster_url?: string | null;
  media_type?: string;
  caption: string | null;
  tags: string | null;
  created_at: string;
  like_count: number;
  liked_by_me: number;
  saved_by_me: number;
  comments?: CommentRow[];
};

type CommentRow = {
  id: string;
  user_id: string;
  username: string;
  body: string;
  created_at: string;
};

type StoryRow = {
  id: string;
  user_id: string;
  username: string;
  avatar_key: string | null;
  created_at: string;
  expires_at: string;
  seen: number;
  is_mine: number;
};

type HomeResponse = {
  posts: PostRow[];
  stories: StoryRow[];
  next_cursor?: string | null;
};

// R2 keys are stored relative to the bucket; a Worker route serves them.
const ABSOLUTE_URI = /^[a-z][a-z0-9+.-]*:/i;

function mediaUrl(key: string | null | undefined): string {
  if (!key || typeof key !== 'string') return '';
  // Already a URL: http(s) from R2, or a device URI (blob:, data:, file:).
  if (ABSOLUTE_URI.test(key)) return key;
  return `${API_BASE}/media/${key.replace(/^\/+/, '')}`;
}

function splitTags(raw: string | null): string[] {
  return (raw ?? '')
    .split(/[\s,]+/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function mapComment(row: CommentRow): FeedComment {
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username,
    text: row.body,
    createdAt: row.created_at,
  };
}

function mapPost(row: PostRow): FeedPost {
  const url = mediaUrl(row.image_key);
  const type: PostMediaKind = row.media_type === 'video' ? 'video' : 'image';
  const poster = row.poster_url ? mediaUrl(row.poster_url) : undefined;
  return {
    id: row.id,
    author: {
      id: row.user_id,
      username: row.username,
      avatar: mediaUrl(row.avatar_key),
    },
    media: [{ id: `${row.id}-media-0`, type, url, thumbnail: poster }],
    image: url,
    caption: row.caption ?? '',
    tags: splitTags(row.tags),
    createdAt: row.created_at,
    likes: Number(row.like_count ?? 0),
    likedByMe: Boolean(row.liked_by_me),
    savedByMe: Boolean(row.saved_by_me),
    comments: (row.comments ?? []).map(mapComment),
  };
}

function mapStory(row: StoryRow): FeedStory {
  return {
    id: row.id,
    author: {
      id: row.user_id,
      username: row.username,
      avatar: mediaUrl(row.avatar_key),
    },
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    seen: Boolean(row.seen),
    isMine: Boolean(row.is_mine),
  };
}

/* -------------------------------------------------------------------------- */
/* Network helpers                                                            */
/* -------------------------------------------------------------------------- */

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const token = await loadSession();
    setMediaAuthToken(token);
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : null),
        ...(token ? { Authorization: `Bearer ${token}` } : null),
        ...init?.headers,
      },
    });
    if (!response.ok) {
      throw new Error(`${path} failed with ${response.status}`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Posts created on this device while no Worker is configured. The real feed
 * comes from D1 once `EXPO_PUBLIC_API_URL` is set; until then these sit on top
 * of the sample page so an upload is visible where it belongs.
 */
const localPosts: FeedPost[] = [];

/** Puts a just-created post at the top of the offline feed. */
export function prependLocalPost(post: FeedPost) {
  localPosts.unshift(post);
}

function updateLocalPost(postId: string, patch: Partial<FeedPost>) {
  const index = localPosts.findIndex((post) => post.id === postId);
  if (index >= 0) localPosts[index] = { ...localPosts[index], ...patch };
}

/**
 * Loads one page of the home feed. `cursor === null` fetches the first page.
 * Falls back to the sample feed when no Worker is configured or it errors.
 */
export async function loadHomeFeed(
  cursor: string | null = null,
  limit = 10
): Promise<FeedPage> {
  if (!isFeedApiConfigured) {
    if (cursor) return emptyPage();
    const page = samplePage();
    return { ...page, posts: [...localPosts, ...page.posts] };
  }

  try {
    const query = `limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const data = await request<HomeResponse>(`/api/home?${query}`);
    return {
      posts: (data.posts ?? []).map(mapPost),
      stories: (data.stories ?? []).map(mapStory),
      cursor: data.next_cursor ?? null,
      source: 'd1',
    };
  } catch {
    return cursor ? emptyPage() : samplePage();
  }
}

export async function setPostLiked(postId: string, liked: boolean): Promise<void> {
  if (!isFeedApiConfigured) {
    const post = localPosts.find((item) => item.id === postId);
    if (post) {
      const delta = post.likedByMe === liked ? 0 : liked ? 1 : -1;
      updateLocalPost(postId, { likedByMe: liked, likes: Math.max(0, post.likes + delta) });
    }
    return;
  }
  await request(`/api/posts/${encodeURIComponent(postId)}/like`, {
    method: 'POST',
    body: JSON.stringify({ liked }),
  });
}

export async function setPostSaved(postId: string, saved: boolean): Promise<void> {
  if (!isFeedApiConfigured) {
    updateLocalPost(postId, { savedByMe: saved });
    return;
  }
  await request(`/api/posts/${encodeURIComponent(postId)}/save`, {
    method: 'POST',
    body: JSON.stringify({ saved }),
  });
}

export async function addComment(postId: string, body: string): Promise<FeedComment | null> {
  if (!isFeedApiConfigured) return null;
  const row = await request<CommentRow>(
    `/api/posts/${encodeURIComponent(postId)}/comments`,
    { method: 'POST', body: JSON.stringify({ body }) }
  );
  return mapComment(row);
}

/** Turns a feed media field into something <Image source={...} /> accepts. */
export function toImageSource(media: MediaSource | null | undefined) {
  if (media === null || media === undefined || media === '') return undefined;
  // Bundled asset: pass straight through (Image accepts both forms).
  if (typeof media !== 'string') return media;
  if (ABSOLUTE_URI.test(media)) {
    const workerMediaPrefix = `${API_BASE.replace(/\/+$/, '')}/media/`;
    const headers = media.startsWith(workerMediaPrefix) ? getMediaAuthHeaders() : undefined;
    return { uri: media, headers };
  }
  const url = mediaUrl(media);
  return url ? { uri: url, headers: getMediaAuthHeaders() } : undefined;
}

/** Whole days between a post's timestamp and now (0 means "today"). */
export function daysSince(isoDate: string): number {
  const then = new Date(isoDate).getTime();
  if (Number.isNaN(then)) return 0;
  const days = Math.floor((Date.now() - then) / 86_400_000);
  return Math.max(0, days);
}

/* -------------------------------------------------------------------------- */
/* Offline sample feed (bundled media, used until the Worker answers)          */
/* -------------------------------------------------------------------------- */

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

function daysFromNow(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

const me: FeedUser = {
  id: 'me',
  username: 'you',
  avatar: require('@/assets/images/profile1.jpg'),
};

function emptyPage(): FeedPage {
  return { posts: [], stories: [], cursor: null, source: 'sample' };
}

function samplePage(): FeedPage {
  return {
    posts: [
      {
        id: 'sample-craby',
        author: {
          id: 'u-craby',
          username: 'crabyatwork',
          avatar: require('@/assets/images/profile6.jpg'),
        },
        // A mixed carousel: four photos and one video, so the card shows the
        // “1/5” badge, the page dots and the player.
        media: [
          { id: 'sample-craby-m0', type: 'image', url: require('@/assets/images/profile6.jpg') },
          { id: 'sample-craby-m1', type: 'image', url: require('@/assets/images/profile2.jpg') },
          {
            id: 'sample-craby-m2',
            type: 'video',
            url: require('@/assets/videos/sample-flower.mp4'),
            thumbnail: require('@/assets/images/profile3.jpg'),
            width: 1280,
            height: 720,
            duration: 6,
          },
          { id: 'sample-craby-m3', type: 'image', url: require('@/assets/images/profile4.jpg') },
          { id: 'sample-craby-m4', type: 'image', url: require('@/assets/images/profile5.jpg') },
        ],
        image: require('@/assets/images/profile6.jpg'),
        location: 'Terminal 3, Dubai',
        caption: 'Working as hard as my shell',
        tags: ['#2026', '#shellfish'],
        createdAt: hoursAgo(6),
        likes: 128,
        likedBy: 'shinchan',
        likedByMe: false,
        savedByMe: false,
        comments: [
          {
            id: 'sample-c1',
            userId: 'u-shin',
            username: 'shinchan',
            text: 'This is everything 😂',
            createdAt: hoursAgo(5),
          },
          {
            id: 'sample-c2',
            userId: 'u-billa',
            username: 'billa_bad',
            text: 'Shell yeah 🐚',
            createdAt: hoursAgo(4),
          },
        ],
      },
      {
        id: 'sample-billa',
        author: {
          id: 'u-billa',
          username: 'billa_bad',
          avatar: require('@/assets/images/profile3.jpg'),
        },
        media: [
          { id: 'sample-billa-m0', type: 'image', url: require('@/assets/images/profile3.jpg') },
        ],
        image: require('@/assets/images/profile3.jpg'),
        location: 'Mumbai, India',
        caption: 'Black orange',
        tags: ['#newyear'],
        createdAt: hoursAgo(30),
        likes: 64,
        likedBy: 'stuartlittle',
        likedByMe: true,
        savedByMe: false,
        comments: [
          {
            id: 'sample-c3',
            userId: 'u-stuart',
            username: 'stuartlittle',
            text: 'Colours are unreal',
            createdAt: hoursAgo(28),
          },
        ],
      },
      {
        id: 'sample-orbit',
        author: {
          id: 'u-orbit',
          username: 'orbit.music',
          avatar: require('@/assets/images/profile5.jpg'),
          isVerified: true,
        },
        media: [
          {
            id: 'sample-orbit-m0',
            type: 'video',
            url: require('@/assets/videos/sample-flower.mp4'),
            thumbnail: require('@/assets/images/profile5.jpg'),
            width: 1280,
            height: 720,
            duration: 6,
            altText: 'A short film for Orbit Studio headphones.',
          },
        ],
        image: require('@/assets/images/profile5.jpg'),
        caption: 'Hear every layer. Orbit Studio, now in shops.',
        tags: ['#orbitstudio'],
        createdAt: hoursAgo(12),
        likes: 2400,
        likedBy: 'shinchan',
        likedByMe: false,
        savedByMe: false,
        comments: [],
        isSponsored: true,
        audio: { id: 'a-orbit', name: 'Orbit Sessions', artist: 'orbit.music' },
        collaborators: ['studio.orbit'],
      },
    ],
    stories: [
      {
        id: 'story-mine',
        author: me,
        image: require('@/assets/images/profile1.jpg'),
        createdAt: hoursAgo(2),
        expiresAt: daysFromNow(1),
        seen: false,
        isMine: true,
      },
      {
        id: 'story-shinchan',
        author: {
          id: 'u-shin',
          username: 'shinchan',
          avatar: require('@/assets/images/profile2.jpg'),
        },
        image: require('@/assets/images/profile2.jpg'),
        context: {
          badge: 'Media Coverage',
          headline: 'Cabin crew walkout delays 40 flights in one day',
          summary:
            'Three airports reported late departures after the union called a 24-hour strike over new rest rules.',
          facts: [
            '40 flights left more than 90 minutes late, the airport said.',
            'The union and the airline meet again on Friday.',
            'No flights were cancelled.',
          ],
          source: 'Reuters Travel Desk',
          sourceUrl: 'https://www.reuters.com/',
          publishedAt: '3h ago',
          location: 'Mumbai, India',
        },
        createdAt: hoursAgo(3),
        expiresAt: daysFromNow(1),
        seen: false,
        isMine: false,
      },
      {
        id: 'story-billa',
        author: {
          id: 'u-billa',
          username: 'billa_bad',
          avatar: require('@/assets/images/profile3.jpg'),
        },
        image: require('@/assets/images/profile3.jpg'),
        context: {
          badge: 'Fact Check',
          headline: 'This sunset photo is real, the timestamp is not',
          summary:
            'The picture was taken in 2024. The caption says it was shot this week, which is wrong.',
          facts: [
            'The original post is from 12 March 2024.',
            'The colours are not edited.',
            'The location matches the original post.',
          ],
          source: 'Esogram Fact Check Team',
          sourceUrl: 'https://esogram.app/fact-check',
          publishedAt: '4h ago',
          location: 'Venice, Italy',
        },
        createdAt: hoursAgo(4),
        expiresAt: daysFromNow(1),
        seen: false,
        isMine: false,
      },
      {
        id: 'story-stuart',
        author: {
          id: 'u-stuart',
          username: 'stuartlittle',
          avatar: require('@/assets/images/profile4.jpg'),
        },
        image: require('@/assets/images/profile4.jpg'),
        createdAt: hoursAgo(6),
        expiresAt: daysFromNow(1),
        seen: true,
        isMine: false,
      },
      {
        id: 'story-chipku',
        author: {
          id: 'u-chipku',
          username: 'chipku',
          avatar: require('@/assets/images/profile5.jpg'),
        },
        image: require('@/assets/images/profile5.jpg'),
        createdAt: hoursAgo(8),
        expiresAt: daysFromNow(1),
        seen: true,
        isMine: false,
      },
      {
        id: 'story-craby',
        author: {
          id: 'u-craby',
          username: 'crabyatwork',
          avatar: require('@/assets/images/profile6.jpg'),
        },
        image: require('@/assets/images/profile6.jpg'),
        context: {
          badge: 'Verified Context',
          headline: 'The crab photo is from a real airport shift',
          summary:
            'A ground crew photo was shared without context. The airport confirms the shift and the date.',
          facts: [
            'The photo was taken at Dubai International on 4 April.',
            'The airport approved the picture for sharing.',
            'The worker asked not to be named.',
          ],
          source: 'Dubai Airports press office',
          sourceUrl: 'https://www.dubaiairports.ae/',
          publishedAt: '9h ago',
          location: 'Dubai, UAE',
        },
        createdAt: hoursAgo(9),
        expiresAt: daysFromNow(1),
        seen: true,
        isMine: false,
      },
    ],
    cursor: null,
    source: 'sample',
  };
}
