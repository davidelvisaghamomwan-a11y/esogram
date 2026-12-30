/**
 * Reels data layer.
 *
 * One module shapes a reel for the player, the audio page, the effect page and
 * the saved grid, and owns the Reels endpoints:
 *
 *   GET    /api/reels?page=1&limit=5        -> { reels, next_cursor }
 *   POST   /api/reels/:id/like              { liked: boolean }
 *   POST   /api/reels/:id/save              { saved: boolean }
 *   GET    /api/reels/:id/comments          -> comment rows
 *   POST   /api/reels/:id/comments          { body }
 *   DELETE /api/reels/:id                   owner or platform staff
 *
 * The Worker serves reels from the `posts` table (every row with
 * `media_type = 'video'`). When a route answers 404/405 the write is treated as
 * "not stored on the server" and the app keeps the optimistic state, so a like
 * never flips back on an older Worker that does not know the endpoint yet.
 * A real failure (401, 500, offline) rejects, and the store reverts.
 */
import { ApiError, apiRequest, mediaUrl } from './api';
import { isApiConfigured } from './config';
import type { FeedPost, MediaSource, PostRow } from './feed';
import { postPrivacyLabels } from './postPrivacy';
import { postDescription } from './postDescription';
import type { ProfileReel } from './profileData';

/** How many reels the first load and every "load more" asks for. */
export const REELS_PAGE_SIZE = 10;

/** Seconds a reel plays before the progress bar fills. */
export const DEFAULT_REEL_DURATION = 15;

export type ReelAudio = {
  id: string;
  name: string;
  artist: string;
  /** True when the author recorded the sound with the video. */
  isOriginal: boolean;
  /** A direct stream URL for an original sound (added music streams by id). */
  previewUrl?: string | null;
  /** 0 to 1: how loud the clip's own sound is under the added music. */
  videoVolume?: number;
  /** 0 to 1: how loud the added soundtrack is. */
  musicVolume?: number;
  /** True when the Sound button was off when posted: no added music plays. */
  musicMuted?: boolean;
};

export type ReelTagPin = {
  username: string;
  /** Stable user id, so tags and Follow actions never depend on the handle. */
  userId?: string;
  displayName?: string;
  avatarUrl?: string;
  isVerified?: boolean;
  isPrivate?: boolean;
  /** Optional category or verified label shown under the name in the sheet. */
  category?: string;
  x: number;
  y: number;
  time?: number;
  track?: { t: number; x: number; y: number }[];
};

export type ReelCommentPreview = {
  username: string;
  displayName?: string;
  avatarUrl?: string;
  isVerified?: boolean;
};

export type Reel = {
  id: string;
  username: string;
  avatar: MediaSource;
  isVerified?: boolean;
  sensitive?: boolean;
  /** Bundled asset or a URL. Absent means a photo reel: the poster still shows. */
  video?: number | string;
  /** 360p fast-start copy used for instant first frame; absent on old reels. */
  lowVideo?: number | string;
  cachedVideo?: string;
  poster: MediaSource;
  caption: string;
  hasEditorTemplate?: boolean;
  tags: string[];
  mentions: string[];
  tagged: string[];
  location?: string;
  locationId?: string;
  effects: string[];
  audio: ReelAudio;
  createdAt: string;
  likes: number;
  comments: number;
  shares: number;
  views: number;
  /** Gifts already sent on this reel, shown under the gold gift icon. */
  gifts?: number;
  /** Repost count and whether the signed-in account reposted this reel. */
  reposts?: number;
  repostedByMe?: boolean;
  /** True only when a soundtrack is attached; no music hides the music pill. */
  hasMusic?: boolean;
  /** Photo posts that use this audio open as a post; reels open in the player. */
  mediaKind?: 'video' | 'image';
  /** The original creator's post, shown with the Original badge in the grid. */
  isOriginalCreator?: boolean;
  /** Author fields let a Reel hydrate its Follow button without a header fetch. */
  authorId?: string;
  authorDisplayName?: string;
  authorIsPrivate?: boolean;
  /** Latest commenter for the "username and X others commented" preview line. */
  commentPreview?: ReelCommentPreview | null;
  duration: number;
  likedByMe: boolean;
  savedByMe: boolean;
  /** False hides the Download action for viewers. */
  allowDownloads: boolean;
  /** False hides the comment button and blocks new comments. */
  allowComments?: boolean;
  /** False blocks duet, stitch, stickers and add-to-Story reuse. */
  allowReuse?: boolean;
  /** Raw privacy fields used when the owner reopens Privacy settings. */
  audience?: string;
  contentDisclosure?: 'none' | 'own_brand' | 'third_party';
  aiGenerated?: boolean;
  subscriberPreviewSeconds?: number;
  /** Labels shown on the reel (Paid partnership, Promotional content, AI-generated). */
  privacyLabels?: string[];
  /** True when the owner pinned this reel to the top of their profile. */
  pinned?: boolean;
  /** When the reel was pinned, newest first. Null when not pinned. */
  pinnedAt?: string | null;
  /** Tagged accounts with their position, show time and movement keyframes. */
  tagPins: ReelTagPin[];
};

export type ReelComment = {
  id: string;
  userId?: string;
  username: string;
  text: string;
  createdAt: string;
  isVerified?: boolean;
  likes: number;
  /** Top-level comment id when this row is a reply. */
  parentId?: string | null;
  displayName?: string;
  avatarUrl?: string;
  /** The author pinned this comment to the top. */
  pinned?: boolean;
};

/** One camera effect behind `/reels/effects/:effectId`. */
export type ReelEffect = {
  id: string;
  name: string;
  creator: string;
  uses: number;
  description: string;
  /** Ionicons name drawn on the effect page. */
  icon: string;
  /** Colour the effect adds to the preview. */
  tint: string;
  /** Filter in `store/createStore.ts` that carries the effect into a new reel. */
  createFilter: string;
};

/**
 * The effect shelf. `glitter` is the id used by the deep link in the brief;
 * the others give the page something real to browse.
 */
export const REEL_EFFECTS: ReelEffect[] = [
  {
    id: 'glitter',
    name: 'Glitter',
    creator: 'esogram',
    uses: 1284000,
    description: 'Soft gold flecks that drift over the video.',
    icon: 'sparkles',
    tint: '#FFD9A0',
    createFilter: 'Juno',
  },
  {
    id: 'vhs',
    name: 'VHS 97',
    creator: 'maya.films',
    uses: 412000,
    description: 'Tape lines, a warm shift and a slow wobble.',
    icon: 'videocam',
    tint: '#FFC9A3',
    createFilter: 'Valencia',
  },
  {
    id: 'film-grain',
    name: 'Film Grain',
    creator: 'nora_shoots',
    uses: 268000,
    description: 'Fine grain and lifted shadows, like 35mm.',
    icon: 'aperture',
    tint: '#D8D8D8',
    createFilter: 'Moon',
  },
  {
    id: 'neon',
    name: 'Neon Night',
    creator: 'theo_wanders',
    uses: 98500,
    description: 'Cool highlights and a purple edge for night shots.',
    icon: 'flash',
    tint: '#B9D4FF',
    createFilter: 'Clarendon',
  },
];

export function effectById(effectId: string | undefined): ReelEffect | undefined {
  if (!effectId) return undefined;
  return REEL_EFFECTS.find((effect) => effect.id === effectId);
}

/* -------------------------------------------------------------------------- */
/* Labels                                                                     */
/* -------------------------------------------------------------------------- */

/** 1284 -> "1,284", 12840 -> "12.8K", 1284000 -> "1.2M". */
export function formatCount(value: number): string {
  const count = Math.max(0, Number(value) || 0);
  if (count < 1000) return `${count}`;
  if (count < 1_000_000) {
    const thousands = count / 1000;
    return `${thousands >= 100 ? Math.round(thousands) : thousands.toFixed(1).replace(/\.0$/, '')}K`;
  }
  const millions = count / 1_000_000;
  return `${millions >= 100 ? Math.round(millions) : millions.toFixed(1).replace(/\.0$/, '')}M`;
}

export function reelTimeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'now';
  const minutes = Math.max(1, Math.floor((Date.now() - then) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w`;
  return new Date(iso).toLocaleDateString();
}

/** "Original audio · alex_travels" -> parts for the audio page. */
export function parseAudioName(
  audioName: string,
  username: string
): Omit<ReelAudio, 'id'> {
  const [name, artist] = audioName.split('·').map((part) => part.trim());
  return {
    name: name || audioName,
    artist: artist || username,
    isOriginal: /original audio/i.test(audioName),
  };
}

/* -------------------------------------------------------------------------- */
/* Mapping                                                                    */
/* -------------------------------------------------------------------------- */

/** A missing poster must not make the image loader download the video. */
export function safeReelPoster(poster: MediaSource, video?: number | string): MediaSource {
  const posterUri = typeof poster === 'object' ? poster.uri : poster;
  const isVideoUrl = typeof posterUri === 'string' && /\.(mp4|mov|webm|m3u8)(?:[?#]|$)/i.test(posterUri);
  return isVideoUrl || (video != null && posterUri === video) ? '' : poster;
}

export function mapProfileReel(
  reel: ProfileReel,
  context: { avatar: MediaSource; following: boolean; liked: boolean; saved: boolean }
): Reel {
  const caption = reel.caption ?? '';
  const audioName = reel.audioName || `Original audio · ${reel.username}`;
  const audioId = reel.audioId || `audio-original-${reel.username}`;
  const tagPins: ReelTagPin[] = reel.tagPins?.length
    ? reel.tagPins.map((pin) => ({ ...pin }))
    : (reel.tagged ?? []).map((username, index) => ({
        username,
        x: 0.35 + ((index % 3) * 0.15),
        y: 0.35 + ((index % 4) * 0.1),
        time: 0,
        track: [],
      }));
  return {
    id: reel.id,
    username: reel.username,
    avatar: context.avatar,
    isVerified: Boolean(reel.isVerified),
    video: reel.video,
    poster: safeReelPoster(reel.image, reel.video),
    caption,
    tags: (caption.match(/#[\w]+/g) ?? []).map((tag) => tag.slice(1)),
    mentions: (caption.match(/@[\w.]+/g) ?? []).map((mention) => mention.slice(1)),
    tagged: tagPins.map((pin) => pin.username),
    location: reel.location,
    locationId: undefined,
    effects: reel.effects ?? [],
    audio: {
      id: audioId,
      ...parseAudioName(audioName, reel.username),
      videoVolume: reel.videoVolume ?? 1,
      musicVolume: reel.musicVolume ?? 1,
      musicMuted: reel.musicMuted ?? false,
    },
    hasMusic:
      Boolean(reel.audioId && !reel.audioId.startsWith('audio-original')) ||
      Boolean(reel.audioName && !/^Original audio/i.test(reel.audioName)),
    createdAt: reel.createdAt ?? new Date().toISOString(),
    likes: Number(reel.likes ?? 0),
    comments: Number(reel.comments ?? 0),
    shares: Number(reel.shares ?? 0),
    views: Number(reel.views ?? 0),
    gifts: Number(reel.gifts ?? 0),
    duration: DEFAULT_REEL_DURATION,
    likedByMe: context.liked,
    savedByMe: context.saved,
    allowDownloads: reel.allowDownloads !== false,
    allowComments: reel.allowComments !== false,
    allowReuse: reel.allowReuse === true,
    audience: reel.audience,
    contentDisclosure: reel.contentDisclosure ?? 'none',
    aiGenerated: reel.aiGenerated === true,
    subscriberPreviewSeconds: reel.subscriberPreviewSeconds ?? 0,
    privacyLabels: postPrivacyLabels({ contentDisclosure: reel.contentDisclosure, aiGenerated: reel.aiGenerated }),
    tagPins,
    commentPreview: null,
  };
}

export function reelsUsingAudio(reels: Reel[], audioId: string): Reel[] {
  return reels.filter((reel) => reel.audio.id === audioId);
}

/** Original sounds use the creator's post id or the legacy creator handle id. */
export function isOriginalAudioId(audioId: string | null | undefined): boolean {
  return /^(orig_|audio-original-)/.test(String(audioId ?? ''));
}

export function reelsUsingEffect(reels: Reel[], effectId: string): Reel[] {
  return reels.filter((reel) => reel.effects.includes(effectId));
}

/* -------------------------------------------------------------------------- */
/* Network                                                                    */
/* -------------------------------------------------------------------------- */

type ReelTagRow = Partial<ReelTagPin> & {
  username: string;
  user_id?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  is_verified?: number | boolean | null;
  is_private?: number | boolean | null;
  x?: number | null;
  y?: number | null;
  time?: number | null;
};

type ReelRow = {
  id: string;
  username: string;
  user_id?: string | null;
  display_name?: string | null;
  is_private?: number | boolean | null;
  avatar_url?: string | null;
  is_verified?: number | boolean | null;
  video_url?: string | null;
  low_url?: string | null;
  poster_url?: string | null;
  caption?: string | null;
  title?: string | null;
  has_editor_template?: boolean;
  has_music?: number | boolean | null;
  audio_id?: string | null;
  audio_name?: string | null;
  audio_artist?: string | null;
  media_type?: string | null;
  is_original_creator?: number | boolean | null;
  location_id?: string | null;
  location_name?: string | null;
  audio_video_volume?: number | null;
  audio_music_volume?: number | null;
  audio_music_muted?: number | boolean | null;
  likes?: number;
  comments?: number;
  shares?: number;
  views?: number;
  gifts_count?: number;
  effects?: string | string[] | null;
  created_at?: string;
  liked_by_me?: number | boolean;
  saved_by_me?: number | boolean;
  repost_count?: number;
  reposted_by_me?: number | boolean;
  sensitive?: boolean;
  allow_downloads?: number | null;
  audience?: string | null;
  allow_comments?: number | boolean | null;
  allow_reuse?: number | boolean | null;
  content_disclosure?: string | null;
  ai_generated?: number | boolean | null;
  subscriber_preview_seconds?: number | null;
  tagged_users?: ReelTagRow[] | null;
  comment_preview?: {
    username?: string | null;
    display_name?: string | null;
    avatar_url?: string | null;
    is_verified?: number | boolean | null;
  } | null;
};

function normalizeTagPins(rows: ReelTagRow[] | null | undefined): ReelTagPin[] {
  if (!Array.isArray(rows)) return [];
  const seen = new Set<string>();
  const pins: ReelTagPin[] = [];
  for (const row of rows) {
    const username = String(row?.username ?? '').trim().replace(/^@/, '');
    if (!username || seen.has(username.toLowerCase())) continue;
    seen.add(username.toLowerCase());
    const x = Number(row.x), y = Number(row.y);
    const time = Number(row.time);
    const userId = row.userId ?? row.user_id;
    const displayName = row.displayName ?? row.display_name;
    const avatarUrl = row.avatarUrl ?? row.avatar_url;
    const verified = row.isVerified ?? row.is_verified;
    const isPrivate = row.isPrivate ?? row.is_private;
    pins.push({
      username,
      ...(userId ? { userId: String(userId) } : {}),
      ...(displayName ? { displayName: String(displayName) } : {}),
      ...(avatarUrl ? { avatarUrl: String(avatarUrl) } : {}),
      ...(verified !== undefined && verified !== null ? { isVerified: Boolean(verified) } : {}),
      ...(isPrivate !== undefined && isPrivate !== null ? { isPrivate: Boolean(isPrivate) } : {}),
      ...(row.category ? { category: row.category } : {}),
      x: Number.isFinite(x) ? Math.max(0.04, Math.min(0.96, x)) : 0.5,
      y: Number.isFinite(y) ? Math.max(0.08, Math.min(0.92, y)) : 0.5,
      time: Number.isFinite(time) ? Math.max(0, time) : 0,
      track: Array.isArray(row.track) ? row.track : [],
    });
  }
  return pins;
}

export function mapReelRow(row: ReelRow): Reel {
  const effects =
    typeof row.effects === 'string'
      ? row.effects.split(',').map((item) => item.trim()).filter(Boolean)
      : row.effects ?? [];
  const caption = postDescription(row.caption, row.title);
  const tagPins = normalizeTagPins(row.tagged_users);
  const audioId = row.audio_id ?? `audio-original-${row.username}`;
  const hasMusic =
    row.has_music !== undefined && row.has_music !== null
      ? Boolean(row.has_music)
      : Boolean(row.audio_id && !isOriginalAudioId(row.audio_id));
  const preview = row.comment_preview?.username
    ? {
        username: String(row.comment_preview.username),
        displayName: row.comment_preview.display_name ? String(row.comment_preview.display_name) : undefined,
        avatarUrl: row.comment_preview.avatar_url ? String(row.comment_preview.avatar_url) : undefined,
        isVerified: Boolean(row.comment_preview.is_verified),
      }
    : null;
  return {
    id: row.id,
    username: row.username,
    authorId: row.user_id ? String(row.user_id) : undefined,
    authorDisplayName: row.display_name ? String(row.display_name) : undefined,
    authorIsPrivate: Boolean(row.is_private),
    avatar: row.avatar_url ?? '',
    isVerified: Boolean(row.is_verified),
    sensitive: Boolean(row.sensitive),
    video: row.video_url ?? undefined,
    lowVideo: row.low_url ?? undefined,
    poster: safeReelPoster(row.poster_url ?? '', row.video_url ?? undefined),
    caption,
    hasEditorTemplate: row.has_editor_template === true,
    tags: (caption.match(/#[\w]+/g) ?? []).map((tag) => tag.slice(1)),
    mentions: (caption.match(/@[\w.]+/g) ?? []).map((mention) => mention.slice(1)),
    tagged: tagPins.map((pin) => pin.username),
    location: row.location_name ?? undefined,
    locationId: row.location_id ?? undefined,
    effects: effects.length ? effects : ['glitter'],
    audio: {
      id: audioId,
      name: row.audio_name || `Original audio · ${row.username}`,
      artist: row.audio_artist || row.username,
      isOriginal: !hasMusic,
      videoVolume: row.audio_video_volume ?? 1,
      musicVolume: row.audio_music_volume ?? 1,
      musicMuted: row.audio_music_muted === true || Number(row.audio_music_muted ?? 0) === 1,
    },
    hasMusic,
    mediaKind: row.media_type === 'image' ? 'image' : 'video',
    isOriginalCreator: Boolean(row.is_original_creator),
    commentPreview: preview,
    createdAt: row.created_at ?? new Date().toISOString(),
    likes: Number(row.likes ?? 0),
    comments: Number(row.comments ?? 0),
    shares: Number(row.shares ?? 0),
    views: Number(row.views ?? 0),
    gifts: Number(row.gifts_count ?? 0),
    duration: DEFAULT_REEL_DURATION,
    likedByMe: Boolean(row.liked_by_me),
    savedByMe: Boolean(row.saved_by_me),
    reposts: Number(row.repost_count ?? 0),
    repostedByMe: Boolean(row.reposted_by_me),
    allowDownloads: row.allow_downloads === undefined || row.allow_downloads === null ? true : Boolean(row.allow_downloads),
    allowComments: row.allow_comments === undefined || row.allow_comments === null ? true : Boolean(row.allow_comments),
    allowReuse: row.allow_reuse === true || Number(row.allow_reuse ?? 0) === 1,
    audience: typeof row.audience === 'string' ? row.audience : undefined,
    contentDisclosure: row.content_disclosure === 'own_brand' || row.content_disclosure === 'third_party' ? row.content_disclosure : 'none',
    aiGenerated: row.ai_generated === true || Number(row.ai_generated ?? 0) === 1,
    subscriberPreviewSeconds: Math.max(0, Number(row.subscriber_preview_seconds ?? 0) || 0),
    privacyLabels: postPrivacyLabels({ contentDisclosure: row.content_disclosure, aiGenerated: row.ai_generated }),
    tagPins,
  };
}

/** Shape a newly published post for the player without waiting for a refresh. */
export function reelFromPostRow(row: PostRow): Reel {
  return mapReelRow({
    id: row.id,
    username: row.username,
    user_id: row.user_id ?? null,
    avatar_url: mediaUrl(row.avatar_key),
    is_verified: row.is_verified,
    video_url: row.image_url || mediaUrl(row.image_key),
    low_url: row.low_url || mediaUrl(row.low_key),
    poster_url: row.poster_url || mediaUrl(row.poster_key),
    caption: row.caption, title: row.title,
    has_editor_template: row.has_editor_template,
    audio_id: row.audio?.id,
    audio_name: row.audio?.name,
    audio_artist: row.audio?.artist,
    location_id: row.location_id,
    location_name: row.location_name,
    audio_video_volume: row.audio?.video_volume,
    audio_music_volume: row.audio?.music_volume,
    audio_music_muted: row.audio?.music_muted,
    created_at: row.created_at,
    likes: row.like_count,
    comments: row.comments?.length,
    liked_by_me: row.liked_by_me,
    saved_by_me: row.saved_by_me,
    sensitive: row.sensitive,
    allow_downloads: row.allow_downloads === undefined || row.allow_downloads === null ? 1 : Number(row.allow_downloads),
    tagged_users: (row.tagged_users ?? []).map((tag) => ({
      ...tag,
      user_id: (tag as { user_id?: string }).user_id ?? null,
      display_name: (tag as { display_name?: string }).display_name ?? null,
      avatar_url: (tag as { avatar_url?: string }).avatar_url ?? null,
    })),
  });
}

/** A profile post page can contain video posts that are outside the main feed page. */
export function reelFromFeedPost(post: FeedPost): Reel | null {
  const media = post.media.find((slide) => slide.type === 'video');
  if (media?.type !== 'video') return null;
  const uri = (source: MediaSource | undefined) =>
    typeof source === 'string' ? source : typeof source === 'object' && source !== null ? source.uri : undefined;
  const video = uri(media.url);
  if (!video) return null;
  return mapReelRow({
    id: post.id, username: post.author.username, avatar_url: uri(post.author.avatar),
    is_verified: post.author.isVerified, video_url: video, low_url: uri(media.lowUrl), poster_url: uri(media.thumbnail),
    caption: post.caption, audio_id: post.audio?.id, audio_name: post.audio?.name,
    audio_artist: post.audio?.artist, location_id: post.locationId ?? null, location_name: post.location ?? null,
    audio_video_volume: post.audio?.videoVolume,
    audio_music_volume: post.audio?.musicVolume, audio_music_muted: post.audio?.musicMuted, created_at: post.createdAt, likes: post.likes,
    comments: post.comments.length, liked_by_me: Number(post.likedByMe),
    saved_by_me: Number(post.savedByMe), sensitive: post.sensitive,
    views: post.views ?? 0,
    allow_downloads: post.allowDownloads === false ? 0 : 1,
    audience: post.audience === 'friends' ? 'FRIENDS' : post.audience === 'subscribers' ? 'SUBSCRIBERS' : post.audience === 'only_me' ? 'ONLY_ME' : post.audience === 'close_friends' ? 'CLOSE_FRIENDS' : 'EVERYONE',
    allow_comments: post.allowComments === false ? 0 : 1,
    allow_reuse: post.allowReuse === true ? 1 : 0,
    content_disclosure: post.contentDisclosure ?? 'none',
    ai_generated: post.aiGenerated === true ? 1 : 0,
    subscriber_preview_seconds: post.subscriberPreviewSeconds ?? 0,
    tagged_users: (post.taggedUsers ?? []).map((username, index) => ({
      username,
      x: 0.35 + ((index % 3) * 0.15),
      y: 0.35 + ((index % 4) * 0.1),
      time: 0,
    })),
  });
}

/** Raises for a real fault; resolves for "the Worker has no reel routes". */
async function write(path: string, init?: RequestInit, timeoutMs?: number): Promise<'stored' | 'unsupported'> {
  if (!isApiConfigured) return 'unsupported';
  try {
    await apiRequest(path, init, timeoutMs);
    return 'stored';
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
      return 'unsupported';
    }
    throw error;
  }
}

export async function fetchPostAudio(id: string) {
  const data = await apiRequest<{
    name: string; artist: string; count: number; reusable: boolean; is_original: boolean; reels: ReelRow[];
  }>(`/api/reels/audio/${encodeURIComponent(id)}`);
  return { ...data, reels: data.reels.map(mapReelRow) };
}

/** One page from the Worker, or null when the endpoint is not there yet. */
export async function fetchReelPage(page: number, limit = REELS_PAGE_SIZE): Promise<Reel[] | null> {
  if (!isApiConfigured) return null;
  try {
    const data = await apiRequest<{ reels?: ReelRow[] }>(
      `/api/reels?page=${page}&limit=${limit}`
    );
    if (!Array.isArray(data.reels)) throw new Error('Invalid reel response');
    return data.reels.map(mapReelRow);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) return null;
    throw error;
  }
}

// POST adds the like, DELETE removes it, which is the pair in the contract.
export async function sendReelLike(reelId: string, liked: boolean) {
  return write(`/api/reels/${encodeURIComponent(reelId)}/like`, {
    method: liked ? 'POST' : 'DELETE',
    body: liked ? JSON.stringify({ liked }) : undefined,
  });
}

export async function sendReelSave(reelId: string, saved: boolean) {
  return write(`/api/reels/${encodeURIComponent(reelId)}/save`, {
    method: saved ? 'POST' : 'DELETE',
    body: saved ? JSON.stringify({ saved }) : undefined,
  });
}

export async function sendReelComment(reelId: string, body: string) {
  return write(`/api/reels/${encodeURIComponent(reelId)}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
}

export async function sendReelReport(reelId: string, reason: string) {
  return write(`/api/reels/${encodeURIComponent(reelId)}/report`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function deleteReelRemote(reelId: string, reason?: string, note?: string) {
  // Permanent deletion removes every R2 object before the Worker answers. Large
  // videos can make that take longer than the normal request timeout, so wait
  // longer instead of showing a failure after the Worker has already deleted it.
  return write(
    `/api/reels/${encodeURIComponent(reelId)}`,
    { method: 'DELETE', ...(reason ? { body: JSON.stringify({ reason, ...(note ? { note } : {}) }) } : {}) },
    120000
  );
}
