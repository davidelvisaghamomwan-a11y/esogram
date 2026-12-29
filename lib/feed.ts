import { abortable } from './abortable';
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

import { API_BASE_URL as API_BASE, MEDIA_CDN_URL, isApiConfigured as isFeedApiConfigured } from './config';
import { postPrivacyLabels } from './postPrivacy';
import { postDescription } from './postDescription';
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
  isVerified?: boolean;
  isAi?: boolean;
};

export type FeedComment = {
  id: string;
  userId: string;
  username: string;
  text: string;
  createdAt: string;
  isVerified?: boolean;
  /** Top-level comment id for replies, null for top-level comments. */
  parentId?: string | null;
  displayName?: string;
  avatarUrl?: string;
};

export type PostMediaKind = 'image' | 'video';

/** One slide of a post: a photo or a video. */
export type PostMediaItem = {
  id: string;
  type: PostMediaKind;
  url: MediaSource;
  /** Poster frame for a video, or the 320 px JPEG copy of a photo. */
  thumbnail?: MediaSource;
  /** 1080 px JPEG copy of a photo, used when the main file fails to decode. */
  preview?: MediaSource;
  /** Smaller H.264 copy used when Data Saver is on. */
  lowUrl?: MediaSource;
  width?: number;
  height?: number;
  /** Seconds, videos only. */
  duration?: number;
  altText?: string;
};

export type PostAudio = {
  id: string;
  name: string;
  artist: string;
  artworkUrl?: string | null;
  /** Direct stream URL for an original sound. Catalogue songs stream by id. */
  previewUrl?: string | null;
  /** Where the selected clip starts in the song, in seconds. */
  startTime?: number;
  /** Selected clip length in seconds (15 s at most for a photo). */
  duration?: number;
  /** Repeat a short song until the media ends. */
  loopToFit?: boolean;
  photoBeatMs?: unknown;
  /** 0 to 1: the clip's own sound level. */
  videoVolume?: number;
  /** 0 to 1: the added soundtrack level. */
  musicVolume?: number;
  /** True when the Sound button was off when posted: no added music plays. */
  musicMuted?: boolean;
};

/** An author can carry the blue check; plain feed users do not. */
export type FeedAuthor = FeedUser & { isVerified?: boolean };

export type FeedPost = {
  id: string;
  source?: 'followingUser' | 'followedHashtag' | 'suggested' | 'own';
  author: FeedAuthor;
  /** Every photo and video in order. One item is a single post, more is a carousel. */
  media: PostMediaItem[];
  caption: string;
  title?: string;
  linkUrl?: string | null;
  /** An Esogram video linked inside this post; tap opens its reel. */
  linkedPostId?: string | null;
  hasEditorTemplate?: boolean;
  tags: string[];
  mentions?: string[];
  collaborators?: string[];
  taggedUsers?: string[];
  createdAt: string;
  likes: number;
  /** Latest comment count from the live-count check; overrides comments.length when set. */
  liveCommentCount?: number;
  /** Name shown in “Liked by …”. */
  likedBy?: string;
  likedByMe: boolean;
  savedByMe: boolean;
  comments: FeedComment[];
  /** Optional place tag shown under the author name. */
  location?: string;
  /** Slug used by /explore/location/:locationId. */
  locationId?: string;
  isSponsored?: boolean;
  audio?: PostAudio;
  /** The first photo or poster frame, kept for grids and thumbnails. */
  image?: MediaSource;
  /** Who can see the post. Close Friends posts keep their green label. */
  audience?: 'everyone' | 'close_friends' | 'friends' | 'subscribers' | 'only_me';
  /** False hides the comment button and comments on this post. */
  allowComments?: boolean;
  /** False blocks duet, stitch, stickers and add-to-Story reuse. */
  allowReuse?: boolean;
  /** Disclosure and AI labels shown on the post. */
  contentDisclosure?: 'none' | 'own_brand' | 'third_party';
  aiGenerated?: boolean;
  privacyLabels?: string[];
  subscriberPreviewSeconds?: number;
  /** The AI scan marked it sensitive: the media waits behind a tap-to-view cover. */
  sensitive?: boolean;
  /** Gifts already sent on this post, shown under the gift icon. */
  gifts?: number;
  /** False hides the Download action on a reel. */
  allowDownloads?: boolean;
  /** Play count for a reel, when the server row carries it. */
  views?: number;
  /** How many accounts reposted this post. */
  reposts?: number;
  /** True when the signed-in account has reposted this post. */
  repostedByMe?: boolean;
  /** Set on feed and profile Reposts entries: who reposted, never the author. */
  repostedBy?: {
    id?: string;
    username: string;
    avatar?: MediaSource;
    repostedAt?: string;
  } | null;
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
  author: FeedAuthor;
  /** Full-bleed story photo; falls back to the author avatar when absent. */
  image?: MediaSource;
  context?: StoryContext;
  /** Latest story time: also used with expiresAt to keep the ring live. */
  createdAt: string;
  expiresAt: string;
  /** Oldest unseen story time, used only to order this ring in the tray. */
  orderAt?: string;
  seen: boolean;
  isMine: boolean;
  /** A Close Friends story keeps a green ring for the people on the list. */
  audience?: 'everyone' | 'close_friends';
  visibilityVerified?: boolean;
};

export type FeedPage = {
  posts: FeedPost[];
  stories: FeedStory[];
  cursor: string | null;
  source: 'd1' | 'sample';
  /** Why the page is empty, when the request failed. */
  error?: string;
};

/* -------------------------------------------------------------------------- */
/* D1 row shapes as returned by the Worker                                    */
/* -------------------------------------------------------------------------- */

export type PostRow = {
  editor_data?: { music?: { loopToFit?: boolean } | null; photo_beat_ms?: unknown } | null;
  location_id?: string | null;
  location_name?: string | null;
  source?: 'followingUser' | 'followedHashtag' | 'suggested' | 'own';
  audio?: {
    id: string;
    name: string;
    artist: string;
    artwork_url?: string | null;
    preview_url?: string | null;
    start_at?: number | null;
    duration?: number | null;
    video_volume?: number | null;
    music_volume?: number | null;
    music_muted?: number | boolean | null;
  } | null;
  /** The extra slides of a carousel post, in order. Empty for one photo. */
  carousel?: Array<{
    image_key: string;
    image_url?: string | null;
    media_type?: string | null;
    poster_key?: string | null;
    poster_url?: string | null;
    thumb_key?: string | null;
    thumb_url?: string | null;
    preview_key?: string | null;
    preview_url?: string | null;
  }> | null;
  id: string;
  user_id: string;
  username: string;
  avatar_key: string | null;
  is_verified?: number | boolean | null;
  is_ai?: number | boolean | null;
  image_key: string;
  image_url?: string | null;
  poster_key?: string | null;
  poster_url?: string | null;
  /** 320 px copy of a photo; absent on posts made before the media engine. */
  thumb_key?: string | null;
  thumb_url?: string | null;
  /** 1080 px copy of a photo. */
  preview_key?: string | null;
  preview_url?: string | null;
  /** Smaller H.264 video copy (Data Saver). */
  low_key?: string | null;
  low_url?: string | null;
  /** What the device measured and did to the file. */
  media?: {
    mime_type?: string | null;
    original_bytes?: number | null;
    optimized_bytes?: number | null;
    original_width?: number | null;
    original_height?: number | null;
    optimized_width?: number | null;
    optimized_height?: number | null;
    duration_ms?: number | null;
    frame_rate?: number | null;
    compression_format?: string | null;
    quality?: string | null;
    upload_status?: string | null;
  } | null;
  media_type?: string;
  caption: string | null;
  title?: string | null;
  link_url?: string | null;
  linked_post_id?: string | null;
  has_editor_template?: boolean;
  tags: string | null;
  created_at: string;
  like_count: number;
  liked_by_me: number;
  saved_by_me: number;
  repost_count?: number;
  reposted_by_me?: boolean | number;
  reposted_by?: {
    id?: string;
    username?: string;
    avatar_url?: string;
    reposted_at?: string;
  } | null;
  comments?: CommentRow[];
  /** Present on newer Worker answers: the AI scan marked this post sensitive. */
  sensitive?: boolean;
  /** 0 hides the Download action on a reel; missing means allowed. */
  allow_downloads?: number | boolean | null;
  audience?: string | null;
  allow_comments?: number | boolean | null;
  allow_reuse?: number | boolean | null;
  content_disclosure?: string | null;
  ai_generated?: number | boolean | null;
  subscriber_preview_seconds?: number | null;
  view_count?: number | null;
  collaborators?: string[];
  /** Reel tag positions, show time and movement keyframes from the Worker. */
  tagged_users?: { username: string; x: number; y: number; time?: number; track?: { t: number; x: number; y: number }[] }[];
};

type CommentRow = {
  id: string;
  post_id?: string;
  user_id: string;
  author_id?: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  is_ai?: number | boolean | null;
  body: string;
  text?: string;
  parent_id?: string | null;
  created_at: string;
  is_verified?: number | boolean | null;
};

type StoryRow = {
  id: string;
  user_id: string;
  username: string;
  avatar_key: string | null;
  is_verified?: number | boolean | null;
  created_at: string;
  expires_at: string;
  seen: number;
  is_mine: number;
  audience?: string;
  visibility_verified?: boolean;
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
  // The CDN in front of the Worker serves the same /media/<key> paths.
  return `${MEDIA_CDN_URL || API_BASE}/media/${key.replace(/^\/+/, '')}`;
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
    userId: row.user_id ?? row.author_id ?? row.username,
    username: row.username,
    text: row.body ?? row.text ?? '',
    createdAt: row.created_at,
    isVerified: Boolean(row.is_verified),
    parentId: row.parent_id ?? null,
    ...(row.display_name ? { displayName: row.display_name } : {}),
    ...(row.avatar_url ? { avatarUrl: row.avatar_url } : {}),
  };
}

/** One row from GET /api/home or POST /api/posts, as the feed draws it. */
export function feedPostFromRow(row: PostRow): FeedPost {
  // Prefer canonical URLs returned by the Worker; fall back to stored R2 keys
  // for older API responses. This keeps media on the same origin as the feed.
  const url = row.image_url || mediaUrl(row.image_key);
  const type: PostMediaKind = row.media_type === 'video' ? 'video' : 'image';
  const poster = row.poster_url || mediaUrl(row.poster_key) || undefined;
  // A photo shows its 320 px copy while the full one loads. A video keeps the
  // poster frame it already had.
  const thumb = row.thumb_url || mediaUrl(row.thumb_key) || undefined;
  const thumbnail = type === 'video' ? (poster !== url ? poster : undefined) : (thumb ?? undefined);
  const preview = type === 'image' ? (row.preview_url || mediaUrl(row.preview_key) || undefined) : undefined;
  // The stored width and height keep the feed box at the true ratio, so a photo
  // does not resize a card after it loads.
  const width = row.media?.optimized_width ?? undefined;
  const height = row.media?.optimized_height ?? undefined;
  return {
    id: row.id,
    source: row.source,
    locationId: row.location_id ?? undefined,
    location: row.location_name ?? undefined,
    author: {
      id: row.user_id,
      username: row.username,
      avatar: mediaUrl(row.avatar_key),
      isVerified: Boolean(row.is_verified),
      isAi: Boolean(row.is_ai),
    },
    ...(row.view_count === undefined || row.view_count === null ? null : { views: Number(row.view_count) }),
    // Text-only character posts have no media; stored slides form a carousel.
    media: row.media_type === 'text' ? [] : [
      { id: `${row.id}-media-0`, type, url, thumbnail, preview, lowUrl: row.low_url || mediaUrl(row.low_key) || undefined, width, height,
        ...(type === 'video' && typeof row.media?.duration_ms === 'number' && row.media.duration_ms > 0
          ? { duration: row.media.duration_ms / 1000 }
          : null) },
      ...(Array.isArray(row.carousel) ? row.carousel : []).filter((slide) => slide && typeof slide === 'object').map((slide, index) => {
        const slideType: PostMediaKind = slide.media_type === 'video' ? 'video' : 'image';
        const slidePoster = slide.poster_url || mediaUrl(slide.poster_key) || undefined;
        const slideUrl = slide.image_url || mediaUrl(slide.image_key);
        return {
          id: `${row.id}-media-${index + 1}`,
          type: slideType,
          url: slideUrl,
          thumbnail:
            slideType === 'video'
              ? (slidePoster !== slideUrl ? slidePoster : undefined)
              : slide.thumb_url || mediaUrl(slide.thumb_key) || undefined,
          preview: slideType === 'image'
            ? (slide.preview_url || mediaUrl(slide.preview_key) || undefined)
            : undefined,
        };
      }),
    ],
    image: url,
    sensitive: Boolean(row.sensitive),
    audience: row.audience === 'FRIENDS' ? 'friends'
      : row.audience === 'SUBSCRIBERS' ? 'subscribers'
        : row.audience === 'ONLY_ME' ? 'only_me'
          : row.audience === 'CLOSE_FRIENDS' ? 'close_friends' : 'everyone',
    allowComments: row.allow_comments === undefined || row.allow_comments === null ? true : Boolean(row.allow_comments),
    allowReuse: row.allow_reuse === true || Number(row.allow_reuse ?? 0) === 1,
    contentDisclosure: row.content_disclosure === 'own_brand' || row.content_disclosure === 'third_party'
      ? row.content_disclosure : 'none',
    aiGenerated: row.ai_generated === true || Number(row.ai_generated ?? 0) === 1,
    privacyLabels: postPrivacyLabels({ contentDisclosure: row.content_disclosure, aiGenerated: row.ai_generated }),
    subscriberPreviewSeconds: Math.max(0, Number(row.subscriber_preview_seconds ?? 0) || 0),
    allowDownloads: row.allow_downloads === undefined || row.allow_downloads === null ? true : Boolean(row.allow_downloads),
    caption: postDescription(row.caption, row.title),
    title: row.title ?? undefined,
    linkUrl: row.link_url ?? null,
    linkedPostId: row.linked_post_id ?? null,
    hasEditorTemplate: row.has_editor_template === true,
    tags: splitTags(row.tags),
    collaborators: Array.isArray(row.collaborators) ? row.collaborators.filter((name): name is string => typeof name === 'string') : undefined,
    taggedUsers: Array.isArray(row.tagged_users) ? row.tagged_users.map((tag) => tag.username) : undefined,
    createdAt: row.created_at,
    likes: Number(row.like_count ?? 0),
    likedByMe: Boolean(row.liked_by_me),
    savedByMe: Boolean(row.saved_by_me),
    reposts: Number(row.repost_count ?? 0),
    repostedByMe: Boolean(row.reposted_by_me),
    repostedBy: row.reposted_by && row.reposted_by.username
      ? {
          id: row.reposted_by.id,
          username: row.reposted_by.username,
          avatar: mediaUrl(row.reposted_by.avatar_url) || undefined,
          repostedAt: row.reposted_by.reposted_at,
        }
      : null,
    comments: (Array.isArray(row.comments) ? row.comments : []).filter((comment) => comment && typeof comment === 'object').map(mapComment),
    audio: row.audio
      ? {
          id: row.audio.id,
          name: row.audio.name,
          artist: row.audio.artist,
          artworkUrl: row.audio.artwork_url ?? null,
          previewUrl: row.audio.preview_url ?? null,
          startTime: Number(row.audio.start_at ?? 0) || 0,
          loopToFit: row.editor_data?.music?.loopToFit === true,
          photoBeatMs: row.editor_data?.photo_beat_ms,
          duration:
            row.audio.duration === null || row.audio.duration === undefined
              ? undefined
              : Number(row.audio.duration),
          videoVolume: row.audio.video_volume ?? 1,
          musicVolume: row.audio.music_volume ?? 1,
          musicMuted: row.audio.music_muted === true || Number(row.audio.music_muted ?? 0) === 1,
        }
      : undefined,
  };
}

function mapStory(row: StoryRow): FeedStory {
  return {
    id: row.id,
    author: {
      id: row.user_id,
      username: row.username,
      avatar: mediaUrl(row.avatar_key),
      isVerified: Boolean(row.is_verified),
    },
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    seen: Boolean(row.seen),
    isMine: Boolean(row.is_mine),
    audience: row.audience === 'CLOSE_FRIENDS' ? 'close_friends' : 'everyone',
    visibilityVerified: row.visibility_verified === true,
  };
}

/* -------------------------------------------------------------------------- */
/* Network helpers                                                            */
/* -------------------------------------------------------------------------- */

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  init?.signal?.addEventListener('abort', cancel, { once: true });
  if (init?.signal?.aborted) cancel();
  // The first feed request after login also waits for the session token and a
  // cold token check on the Worker, so it gets the same budget as apiRequest.
  // An 8 second limit aborted that first request and Home showed "Aborted"
  // until the user pressed Reload.
  const timeout = setTimeout(cancel, 20000);
  try {
    const token = await abortable(loadSession(), controller.signal);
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
    init?.signal?.removeEventListener('abort', cancel);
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
export type FeedViewKey = 'forYou' | 'following' | 'followers' | 'favorites';

/** The four views are real server filters, so each one has its own query. */
const SERVER_VIEW: Record<FeedViewKey, string> = {
  forYou: 'for_you',
  following: 'following',
  followers: 'followers',
  favorites: 'favorites',
};

export async function loadHomeFeed(
  cursor: string | null = null,
  limit = 10,
  view: FeedViewKey = 'forYou',
  signal?: AbortSignal
): Promise<FeedPage> {
  if (!isFeedApiConfigured) {
    if (cursor) return emptyPage();
    const page = samplePage();
    return { ...page, posts: [...localPosts, ...page.posts] };
  }

  try {
    const query = `limit=${limit}&view=${SERVER_VIEW[view]}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const data = await request<HomeResponse>(`/api/home?${query}`, { signal });
    return {
      posts: (Array.isArray(data?.posts) ? data.posts : [])
        .filter((row): row is PostRow => Boolean(row && typeof row === 'object' && typeof row.id === 'string' && typeof row.user_id === 'string' && typeof row.username === 'string'))
        .map(feedPostFromRow),
      stories: (Array.isArray(data?.stories) ? data.stories : [])
        .filter((row): row is StoryRow => Boolean(row && typeof row === 'object' && typeof row.id === 'string' && typeof row.user_id === 'string' && typeof row.username === 'string'))
        .map(mapStory),
      cursor: data.next_cursor ?? null,
      source: 'd1',
    };
  } catch (error) {
    // The screen stays alive, but it must say why it is empty: a silent empty
    // feed looked like "no posts" when the request had actually failed.
    console.warn('Home feed request failed:', error);
    const message = error instanceof Error ? error.message : 'Could not reach the server';
    return { ...(cursor ? emptyPage() : samplePage()), error: message };
  }
}

/**
 * Following feed ranking (three tiers: fresh unseen, shuffled old unseen,
 * then seen fallback). Returns the same post shape as the home feed.
 */
export type FollowingFeedTier = 'unseen_latest' | 'unseen_random' | 'seen_fallback';

export type FollowingFeedPage = {
  posts: FeedPost[];
  cursor: string | null;
  tiersUsed: FollowingFeedTier[];
  exhaustedUnseen: boolean;
  source: 'd1';
  error?: string;
};

/** New random seed for each cold start or explicit refresh. */
export function createFeedSessionSeed(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Long exclude lists travel in a POST body so the URL never overflows. */
const FOLLOWING_GET_EXCLUDE_LIMIT = 24;

type FollowingFeedResponse = {
  items?: PostRow[];
  nextCursor?: string | null;
  tiersUsed?: FollowingFeedTier[];
  exhaustedUnseen?: boolean;
  error?: { code?: string; message?: string };
};

export async function loadFollowingFeedPage(options: {
  cursor?: string | null;
  limit?: number;
  sessionSeed: string;
  excludeIds?: string[];
}): Promise<FollowingFeedPage> {
  const empty: FollowingFeedPage = {
    posts: [],
    cursor: null,
    tiersUsed: [],
    exhaustedUnseen: true,
    source: 'd1',
  };
  if (!isFeedApiConfigured) return empty;
  const cursor = options.cursor ?? null;
  const limit = options.limit ?? 10;
  const excludeIds = Array.from(new Set((options.excludeIds ?? []).filter((id) => typeof id === 'string' && id.length > 0))).slice(-1000);
  try {
    const usePost = excludeIds.length > FOLLOWING_GET_EXCLUDE_LIMIT || Boolean(cursor && cursor.length > 400);
    let data: FollowingFeedResponse;
    if (usePost) {
      data = await request<FollowingFeedResponse>('/api/feed/following', {
        method: 'POST',
        body: JSON.stringify({ cursor, limit, sessionSeed: options.sessionSeed, excludeIds }),
      });
    } else {
      const query = new URLSearchParams();
      query.set('limit', String(limit));
      query.set('sessionSeed', options.sessionSeed);
      if (cursor) query.set('cursor', cursor);
      if (excludeIds.length) query.set('excludeIds', excludeIds.join(','));
      data = await request<FollowingFeedResponse>(`/api/feed/following?${query.toString()}`);
    }
    const posts = (Array.isArray(data?.items) ? data.items : [])
      .filter((row): row is PostRow => Boolean(row && typeof row === 'object' && typeof row.id === 'string' && typeof row.user_id === 'string' && typeof row.username === 'string'))
      .map(feedPostFromRow);
    const tiersUsed = (Array.isArray(data?.tiersUsed) ? data.tiersUsed : []).filter(
      (tier): tier is FollowingFeedTier => tier === 'unseen_latest' || tier === 'unseen_random' || tier === 'seen_fallback'
    );
    return {
      posts,
      cursor: data?.nextCursor ?? null,
      tiersUsed,
      exhaustedUnseen: data?.exhaustedUnseen !== false,
      source: 'd1',
    };
  } catch (error) {
    console.warn('Following feed request failed:', error);
    return { ...empty, error: error instanceof Error ? error.message : 'Could not reach the server' };
  }
}

/** Sends a deduplicated batch of seen post ids to the Worker. */
export async function markPostsSeen(postIds: string[]): Promise<void> {
  if (!isFeedApiConfigured) return;
  const ids = Array.from(new Set(postIds.filter((id) => typeof id === 'string' && id.length > 0))).slice(0, 200);
  if (!ids.length) return;
  await request('/api/feed/seen', {
    method: 'POST',
    body: JSON.stringify({ postIds: ids }),
  });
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

/** Loads the posts an account has reposted, newest first. */
export async function loadUserReposts(username: string): Promise<FeedPost[]> {
  if (!isFeedApiConfigured) return [];
  const response = await request<{ posts: PostRow[] }>(`/api/users/${encodeURIComponent(username)}/reposts`);
  return (Array.isArray(response.posts) ? response.posts : []).map(feedPostFromRow);
}

/** Creates or removes a repost. The original post and its media are untouched. */
export async function setPostReposted(postId: string, reposted: boolean): Promise<{ reposted: boolean; repost_count: number }> {
  if (!isFeedApiConfigured) {
    const post = localPosts.find((item) => item.id === postId);
    if (post) {
      updateLocalPost(postId, {
        repostedByMe: reposted,
        reposts: Math.max(0, (post.reposts ?? 0) + (post.repostedByMe === reposted ? 0 : reposted ? 1 : -1)),
      });
    }
    return { reposted, repost_count: post ? Math.max(0, (post.reposts ?? 0)) : 0 };
  }
  const data = await request<{ reposted?: boolean; repost_count?: number }>(
    `/api/posts/${encodeURIComponent(postId)}/repost`,
    { method: reposted ? 'POST' : 'DELETE' }
  );
  return { reposted: data?.reposted ?? reposted, repost_count: Number(data?.repost_count ?? 0) };
}

export async function loadSavedPosts(): Promise<FeedPost[]> {
  if (!isFeedApiConfigured) return [];
  const response = await request<{ posts: PostRow[] }>('/api/saved?limit=100');
  return (Array.isArray(response.posts) ? response.posts : []).map(feedPostFromRow);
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
    const mediaPrefixes = [`${API_BASE.replace(/\/+$/, '')}/media/`];
    if (MEDIA_CDN_URL) mediaPrefixes.push(`${MEDIA_CDN_URL}/media/`);
    // AI-character media is public (like avatars). Web image fetch with auth
    // headers goes through a blob round-trip that can leave the first carousel
    // slide blank, while the other slides load directly. Skip headers there.
    const isPublicAiCharacterMedia = /\/media\/ai-character\//.test(media);
    const headers = !isPublicAiCharacterMedia && mediaPrefixes.some((prefix) => prefix.length > 1 && media.startsWith(prefix))
      ? getMediaAuthHeaders()
      : undefined;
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

function emptyPage(): FeedPage {
  return { posts: [], stories: [], cursor: null, source: 'sample' };
}

function samplePage(): FeedPage {
  // No sample accounts: an empty feed is better than fake profiles.
  return emptyPage();
}

/** A small, anonymous public feed read for Android's startup preview. */
export async function loadPublicHomePreviewRows(): Promise<PostRow[]> {
  if (!isFeedApiConfigured) return [];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${API_BASE}/api/home?limit=20&view=for_you`, {
      credentials: 'omit',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Could not refresh the public Home preview');
    const data: HomeResponse = await response.json();
    return Array.isArray(data.posts) ? data.posts : [];
  } finally {
    clearTimeout(timeout);
  }
}
