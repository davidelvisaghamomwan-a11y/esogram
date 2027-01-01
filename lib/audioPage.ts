/**
 * Audio page data layer.
 *
 * One audio page is always keyed by its exact `audio_id`:
 *
 *   GET    /api/audio/:id               -> { audio: { ...counts, stream_url } }
 *   GET    /api/audio/:id/reels?page=1  -> { reels, next_cursor }
 *   POST   /api/audio/:id/save          { saved: true }
 *   DELETE /api/audio/:id/save
 *   POST   /api/audio/:id/report        { reason }
 *
 * Counts and the grid come from the same id and the Worker's visibility rules,
 * so private posts never count for other viewers. Without a configured API the
 * page falls back to the reels already on the device with the same audio id.
 */
import { ApiError, apiRequest } from './api';
import { isApiConfigured } from './config';
import { getTrackStreamUrl } from './audioPlayback';
import type { AudioTrack } from './globalMusic';
import type { MediaSource } from './feed';
import { isOriginalAudioId, mapReelRow, type Reel } from './reels';

export const AUDIO_GRID_PAGE_SIZE = 18;

export type AudioInfo = {
  id: string;
  title: string;
  artist: string;
  /** Creator handle for original audio; artist name for a catalogue song. */
  username: string;
  ownerId?: string;
  avatarUrl: string;
  artworkUrl: string | null;
  isOriginal: boolean;
  reelsCount: number;
  plays: number;
  streamUrl: string | null;
  duration: number | null;
  savedByMe: boolean;
};

export type AudioGridItem = Reel & {
  mediaKind: 'video' | 'image';
  isOriginalCreator: boolean;
};

export type AudioReelPage = {
  items: AudioGridItem[];
  nextCursor: string | null;
};

export type AudioFallback = {
  info: AudioInfo;
  items: AudioGridItem[];
};

/** 6 -> "0:06", 65 -> "1:05". */
export function formatAudioTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/**
 * Most viewed first, with the original creator's post always at the front.
 * The Worker applies the same order; the client repeats it for the device
 * fallback and for any page that arrives out of order.
 */
export function sortAudioGrid<T extends { views?: number; createdAt?: string; isOriginalCreator?: boolean }>(
  items: T[]
): T[] {
  return [...items].sort((left, right) => {
    if (Boolean(left.isOriginalCreator) !== Boolean(right.isOriginalCreator)) {
      return left.isOriginalCreator ? -1 : 1;
    }
    const views = Number(right.views ?? 0) - Number(left.views ?? 0);
    if (views !== 0) return views;
    return String(right.createdAt ?? '').localeCompare(String(left.createdAt ?? ''));
  });
}

function mediaUri(value: MediaSource | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return '';
  return typeof value === 'object' && typeof value.uri === 'string' ? value.uri : '';
}

type AudioInfoRow = {
  id?: unknown;
  title?: unknown;
  artist?: unknown;
  username?: unknown;
  owner_id?: unknown;
  avatar_url?: unknown;
  artwork_url?: unknown;
  is_original?: unknown;
  reels_count?: unknown;
  plays?: unknown;
  stream_url?: unknown;
  duration?: unknown;
  saved_by_me?: unknown;
};

export function mapAudioInfo(raw: unknown): AudioInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as AudioInfoRow;
  const id = typeof row.id === 'string' ? row.id : '';
  if (!id) return null;
  const isOriginal = Boolean(row.is_original) || isOriginalAudioId(id);
  const duration = Number(row.duration);
  return {
    id,
    title: typeof row.title === 'string' && row.title ? row.title : 'Audio',
    artist: typeof row.artist === 'string' ? row.artist : '',
    username: typeof row.username === 'string' ? row.username : typeof row.artist === 'string' ? row.artist : '',
    ownerId: typeof row.owner_id === 'string' ? row.owner_id : undefined,
    avatarUrl: typeof row.avatar_url === 'string' ? row.avatar_url : '',
    artworkUrl: typeof row.artwork_url === 'string' && row.artwork_url ? row.artwork_url : null,
    isOriginal,
    reelsCount: Math.max(0, Number(row.reels_count ?? 0) || 0),
    plays: Math.max(0, Number(row.plays ?? 0) || 0),
    streamUrl: typeof row.stream_url === 'string' && row.stream_url ? row.stream_url : null,
    duration: Number.isFinite(duration) && duration > 0 ? duration : null,
    savedByMe: Boolean(row.saved_by_me),
  };
}

/** A grid row from the Worker is the reel shape plus its media kind and badge. */
export function mapAudioGridItem(row: unknown): AudioGridItem | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  if (typeof record.id !== 'string') return null;
  const reel = mapReelRow(record as never);
  return {
    ...reel,
    mediaKind: record.media_type === 'image' ? 'image' : 'video',
    isOriginalCreator: Boolean(record.is_original_creator),
  };
}

/** Loads the audio header and real count by audio_id. Null when no API is set. */
export async function fetchAudioInfo(audioId: string): Promise<AudioInfo | null> {
  if (!isApiConfigured || !audioId) return null;
  try {
    const data = await apiRequest<{ audio?: unknown } | unknown>(
      `/api/audio/${encodeURIComponent(audioId)}`
    );
    const raw = data && typeof data === 'object' && 'audio' in data ? (data as { audio?: unknown }).audio : data;
    return mapAudioInfo(raw);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) return null;
    throw error;
  }
}

/** One page of the grid, all posts using this audio_id. */
export async function fetchAudioReels(
  audioId: string,
  page = 1,
  limit = AUDIO_GRID_PAGE_SIZE
): Promise<AudioReelPage | null> {
  if (!isApiConfigured || !audioId) return null;
  try {
    const data = await apiRequest<{ reels?: unknown[]; next_cursor?: string | null }>(
      `/api/audio/${encodeURIComponent(audioId)}/reels?page=${page}&limit=${limit}`
    );
    const rows = Array.isArray(data?.reels) ? data.reels : [];
    const items = rows
      .map(mapAudioGridItem)
      .filter((item): item is AudioGridItem => Boolean(item));
    return {
      items: sortAudioGrid(items),
      nextCursor: typeof data?.next_cursor === 'string' && data.next_cursor ? data.next_cursor : null,
    };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) return null;
    throw error;
  }
}

/** Device fallback: the loaded reels that carry the same audio_id. */
export function audioPageFromReels(audioId: string, reels: Reel[]): AudioFallback {
  const matches = reels.filter((reel) => reel.audio.id === audioId);
  const isOriginal =
    isOriginalAudioId(audioId) ||
    (matches.length > 0 && matches.every((reel) => reel.audio.isOriginal));
  const withKind: AudioGridItem[] = matches.map((reel) => ({
    ...reel,
    mediaKind: reel.mediaKind ?? 'video',
    isOriginalCreator: false,
  }));
  // The creator's original post is the earliest post using the sound.
  const creator = isOriginal && withKind.length
    ? [...withKind].sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))[0]
    : null;
  const items = sortAudioGrid(
    withKind.map((item) => ({ ...item, isOriginalCreator: Boolean(creator && item.id === creator.id) }))
  );
  const first = creator ?? items[0];
  const artists = Array.from(new Set(items.map((item) => item.audio.artist).filter(Boolean)));
  const info: AudioInfo = {
    id: audioId,
    title: isOriginal ? 'Original audio' : first?.audio.name || 'Audio',
    artist: first?.audio.artist || first?.username || '',
    username: isOriginal
      ? first?.audio.artist || first?.username || ''
      : artists[0] || first?.username || '',
    ownerId: first?.authorId,
    avatarUrl: mediaUri(first?.avatar),
    artworkUrl: null,
    isOriginal,
    reelsCount: items.length,
    plays: items.reduce((total, item) => total + Number(item.views ?? 0), 0),
    streamUrl: isOriginal ? mediaUri(first?.video) || null : getTrackStreamUrl({ id: audioId }),
    duration: null,
    savedByMe: false,
  };
  return { info, items };
}

/** The Saved audio bookmark shape for the music library list. */
export function toAudioTrack(info: AudioInfo, streamUrl?: string | null): AudioTrack {
  return {
    id: info.id,
    title: info.isOriginal ? 'Original audio' : info.title,
    artist: info.artist,
    durationSec: Math.max(1, Math.round(info.duration || 30)),
    mood: info.isOriginal ? 'Original Audio' : 'Trending',
    previewUrl: streamUrl || info.streamUrl || getTrackStreamUrl({ id: info.id }) || '',
    artworkUrl: info.artworkUrl ?? null,
    postsCount: Math.max(0, Math.round(Number(info.reelsCount ?? 0) || 0)),
  };
}

async function audioWrite(path: string, init?: RequestInit): Promise<boolean> {
  if (!isApiConfigured) return false;
  try {
    await apiRequest(path, init);
    return true;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) return false;
    throw error;
  }
}

export async function saveAudioRemote(audioId: string, saved: boolean): Promise<boolean> {
  return audioWrite(`/api/audio/${encodeURIComponent(audioId)}/save`, {
    method: saved ? 'POST' : 'DELETE',
    body: saved ? JSON.stringify({ saved }) : undefined,
  });
}

export async function reportAudioRemote(audioId: string, reason = 'audio'): Promise<boolean> {
  return audioWrite(`/api/audio/${encodeURIComponent(audioId)}/report`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function renameOriginalAudioRemote(
  audioId: string,
  title: string,
  artist?: string
): Promise<{ id: string; name: string; title: string; artist: string; is_original: boolean } | null> {
  if (!isApiConfigured) return null;
  return apiRequest(`/api/reels/audio/${encodeURIComponent(audioId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ title, ...(artist !== undefined ? { artist } : {}) }),
  });
}
