/**
 * Global music catalogue.
 *
 * Every music list in the app reads live tracks from the Audius catalogue
 * through the Esogram Worker. No bundled sample songs are used.
 */
import {
  getAudiusStreamUrl,
  getTrendingAudiusTracks,
  searchAudiusTracks,
  type AudiusTrack,
} from './audius';
import { isApiConfigured } from './config';

export type AudioTrack = {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  mood: 'For You' | 'Trending' | 'Original Audio';
  /** Stream URL from the global catalogue through the Worker. */
  previewUrl: string;
  artworkUrl: string | null;
  /** Real post count for the row subtitle and Hot ranking. */
  postsCount?: number;
};

export const MUSIC_UNAVAILABLE = 'Music is unavailable right now. Check your connection and try again.';

export function toAppTrack(track: AudiusTrack): AudioTrack {
  return {
    id: track.id,
    title: track.name,
    artist: track.artist,
    durationSec: Math.max(1, Math.round(track.duration || 0)),
    mood: 'Trending',
    previewUrl: getAudiusStreamUrl(track.id),
    artworkUrl: track.artworkUrl ?? null,
    postsCount: Math.max(0, Math.round(Number(track.postsCount ?? 0) || 0)),
  };
}

/** Trending global tracks, or search results when a query is given. */
export async function fetchGlobalTracks(query = '', offset = 0, genre = '', signal?: AbortSignal): Promise<AudioTrack[]> {
  if (!isApiConfigured) throw new Error(MUSIC_UNAVAILABLE);
  const value = query.trim();
  const rows = value
    ? await searchAudiusTracks(value, offset, signal)
    : await getTrendingAudiusTracks(genre, offset, signal);
  return rows.map(toAppTrack);
}

/** Seconds as m:ss for track rows. */
export function formatTrackTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
