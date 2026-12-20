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
 *   DELETE /api/reels/:id                   own reel only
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
  /** 0 to 1: how loud the clip's own sound is under the added music. */
  videoVolume?: number;
  /** 0 to 1: how loud the added soundtrack is. */
  musicVolume?: number;
};

export type ReelTagPin = {
  username: string;
  x: number;
  y: number;
  time?: number;
  track?: { t: number; x: number; y: number }[];
};

export type Reel = {
  id: string;
  username: string;
  avatar: MediaSource;
  isVerified?: boolean;
  sensitive?: boolean;
  /** Bundled asset or a URL. Absent means a photo reel: the poster still shows. */
  video?: number | string;
  cachedVideo?: string;
  poster: MediaSource;
  caption: string;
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
  duration: number;
  likedByMe: boolean;
  savedByMe: boolean;
  /** False hides the Download action for viewers. */
  allowDownloads: boolean;
  /** Tagged accounts with their position, show time and movement keyframes. */
  tagPins: ReelTagPin[];
};

export type ReelComment = {
  id: string;
  username: string;
  text: string;
  createdAt: string;
  isVerified?: boolean;
  likes: number;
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
function reelPoster(poster: MediaSource, video?: number | string): MediaSource {
  const posterUri = typeof poster === 'object' ? poster.uri : poster;
  return video != null && posterUri === video ? '' : poster;
}

export function mapProfileReel(
  reel: ProfileReel,
  context: { avatar: MediaSource; following: boolean; liked: boolean; saved: boolean }
): Reel {
  const caption = reel.caption ?? '';
  return {
    id: reel.id,
    username: reel.username,
    avatar: context.avatar,
    isVerified: Boolean(reel.isVerified),
    video: reel.video,
    poster: reelPoster(reel.image, reel.video),
    caption,
    tags: (caption.match(/#[\w]+/g) ?? []).map((tag) => tag.slice(1)),
    mentions: (caption.match(/@[\w.]+/g) ?? []).map((mention) => mention.slice(1)),
    tagged: reel.tagged ?? [],
    location: reel.location,
    locationId: undefined,
    effects: reel.effects ?? [],
    audio: {
      id: reel.audioId,
      ...parseAudioName(reel.audioName, reel.username),
      videoVolume: reel.videoVolume ?? 1,
      musicVolume: reel.musicVolume ?? 1,
    },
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
    tagPins: reel.tagPins ?? (reel.tagged ?? []).map((username, index) => ({
      username,
      x: 0.35 + ((index % 3) * 0.15),
      y: 0.35 + ((index % 4) * 0.1),
      time: 0,
      track: [],
    })),
  };
}

export function reelsUsingAudio(reels: Reel[], audioId: string): Reel[] {
  return reels.filter((reel) => reel.audio.id === audioId);
}

export function reelsUsingEffect(reels: Reel[], effectId: string): Reel[] {
  return reels.filter((reel) => reel.effects.includes(effectId));
}

/* -------------------------------------------------------------------------- */
/* Network                                                                    */
/* -------------------------------------------------------------------------- */

type ReelRow = {
  id: string;
  username: string;
  avatar_url?: string | null;
  is_verified?: number | boolean | null;
  video_url?: string | null;
  poster_url?: string | null;
  caption?: string | null;
  audio_id?: string | null;
  audio_name?: string | null;
  audio_artist?: string | null;
  location_id?: string | null;
  location_name?: string | null;
  audio_video_volume?: number | null;
  audio_music_volume?: number | null;
  likes?: number;
  comments?: number;
  shares?: number;
  views?: number;
  gifts_count?: number;
  effects?: string | string[] | null;
  created_at?: string;
  liked_by_me?: number;
  saved_by_me?: number;
  sensitive?: boolean;
  allow_downloads?: number | null;
  tagged_users?: ReelTagPin[];
};

function mapRow(row: ReelRow): Reel {
  const effects =
    typeof row.effects === 'string'
      ? row.effects.split(',').map((item) => item.trim()).filter(Boolean)
      : row.effects ?? [];
  const caption = row.caption ?? '';
  return {
    id: row.id,
    username: row.username,
    avatar: row.avatar_url ?? '',
    isVerified: Boolean(row.is_verified),
    sensitive: Boolean(row.sensitive),
    video: row.video_url ?? undefined,
    poster: reelPoster(row.poster_url ?? '', row.video_url ?? undefined),
    caption,
    tags: (caption.match(/#[\w]+/g) ?? []).map((tag) => tag.slice(1)),
    mentions: (caption.match(/@[\w.]+/g) ?? []).map((mention) => mention.slice(1)),
    tagged: [],
    location: row.location_name ?? undefined,
    locationId: row.location_id ?? undefined,
    effects: effects.length ? effects : ['glitter'],
    audio: {
      id: row.audio_id ?? `audio-original-${row.username}`,
      name: row.audio_name ?? `Original audio · ${row.username}`,
      artist: row.audio_artist ?? row.username,
      isOriginal: !row.audio_id || row.audio_id.startsWith('audio-original'),
      videoVolume: row.audio_video_volume ?? 1,
      musicVolume: row.audio_music_volume ?? 1,
    },
    createdAt: row.created_at ?? new Date().toISOString(),
    likes: Number(row.likes ?? 0),
    comments: Number(row.comments ?? 0),
    shares: Number(row.shares ?? 0),
    views: Number(row.views ?? 0),
    gifts: Number(row.gifts_count ?? 0),
    duration: DEFAULT_REEL_DURATION,
    likedByMe: Boolean(row.liked_by_me),
    savedByMe: Boolean(row.saved_by_me),
    allowDownloads: row.allow_downloads === undefined || row.allow_downloads === null ? true : Boolean(row.allow_downloads),
    tagPins: Array.isArray(row.tagged_users) ? row.tagged_users : [],
  };
}

/** Shape a newly published post for the player without waiting for a refresh. */
export function reelFromPostRow(row: PostRow): Reel {
  return mapRow({
    id: row.id,
    username: row.username,
    avatar_url: mediaUrl(row.avatar_key),
    is_verified: row.is_verified,
    video_url: row.image_url || mediaUrl(row.image_key),
    poster_url: row.poster_url || mediaUrl(row.poster_key),
    caption: row.caption,
    audio_id: row.audio?.id,
    audio_name: row.audio?.name,
    audio_artist: row.audio?.artist,
    location_id: row.location_id,
    location_name: row.location_name,
    audio_video_volume: row.audio?.video_volume,
    audio_music_volume: row.audio?.music_volume,
    created_at: row.created_at,
    likes: row.like_count,
    comments: row.comments?.length,
    liked_by_me: row.liked_by_me,
    saved_by_me: row.saved_by_me,
    sensitive: row.sensitive,
    allow_downloads: row.allow_downloads === undefined || row.allow_downloads === null ? 1 : Number(row.allow_downloads),
    tagged_users: row.tagged_users ?? [],
  });
}

/** A profile post page can contain video posts that are outside the main feed page. */
export function reelFromFeedPost(post: FeedPost): Reel | null {
  const media = post.media[0];
  if (media?.type !== 'video') return null;
  const uri = (source: MediaSource | undefined) =>
    typeof source === 'string' ? source : typeof source === 'object' && source !== null ? source.uri : undefined;
  const video = uri(media.url);
  if (!video) return null;
  return mapRow({
    id: post.id, username: post.author.username, avatar_url: uri(post.author.avatar),
    is_verified: post.author.isVerified, video_url: video, poster_url: uri(media.thumbnail),
    caption: post.caption, audio_id: post.audio?.id, audio_name: post.audio?.name,
    audio_artist: post.audio?.artist, location_id: post.locationId ?? null, location_name: post.location ?? null,
    audio_video_volume: post.audio?.videoVolume,
    audio_music_volume: post.audio?.musicVolume, created_at: post.createdAt, likes: post.likes,
    comments: post.comments.length, liked_by_me: Number(post.likedByMe),
    saved_by_me: Number(post.savedByMe), sensitive: post.sensitive,
    allow_downloads: post.allowDownloads === false ? 0 : 1,
    tagged_users: [],
  });
}

/** Raises for a real fault; resolves for "the Worker has no reel routes". */
async function write(path: string, init?: RequestInit): Promise<'stored' | 'unsupported'> {
  if (!isApiConfigured) return 'unsupported';
  try {
    await apiRequest(path, init);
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
  return { ...data, reels: data.reels.map(mapRow) };
}

/** One page from the Worker, or null when the endpoint is not there yet. */
export async function fetchReelPage(page: number, limit = REELS_PAGE_SIZE): Promise<Reel[] | null> {
  if (!isApiConfigured) return null;
  try {
    const data = await apiRequest<{ reels?: ReelRow[] }>(
      `/api/reels?page=${page}&limit=${limit}`
    );
    if (!Array.isArray(data.reels)) throw new Error('Invalid reel response');
    return data.reels.map(mapRow);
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

export async function deleteReelRemote(reelId: string) {
  return write(`/api/reels/${encodeURIComponent(reelId)}`, { method: 'DELETE' });
}
