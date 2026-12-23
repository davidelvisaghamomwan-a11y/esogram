import { apiRequest } from './api';
import { API_BASE_URL } from './config';

export type AudiusTrack = {
  id: string;
  name: string;
  artist: string;
  artworkUrl: string | null;
  duration: number;
  /** Real Esogram posts that use this track. */
  postsCount?: number;
};

export type AudiusArtist = {
  id: string;
  name: string;
  handle: string;
  artworkUrl: string | null;
};

// The catalogue is public. Reuse a recently opened page across the music pickers,
// and let simultaneous requests share one network call.
const CATALOGUE_TTL_MS = 60_000;
const CATALOGUE_CACHE_LIMIT = 32;
const catalogue = new Map<string, { rows: (AudiusTrack | AudiusArtist)[]; expires: number }>();
const inFlight = new Map<string, Promise<(AudiusTrack | AudiusArtist)[]>>();

function fetchCatalogue<T extends AudiusTrack | AudiusArtist>(path: string, field: 'tracks' | 'artists', signal?: AbortSignal): Promise<T[]> {
  if (signal) return apiRequest<Partial<Record<typeof field, T[]>>>(path, { signal }, 4000).then((result) => result[field] ?? []);
  const hit = catalogue.get(path);
  if (hit && hit.expires > Date.now()) return Promise.resolve(hit.rows as T[]);
  const pending = inFlight.get(path);
  if (pending) return pending as Promise<T[]>;
  const request = apiRequest<Partial<Record<typeof field, T[]>>>(path).then((result) => {
    const rows = result[field] ?? [];
    catalogue.delete(path);
    if (catalogue.size >= CATALOGUE_CACHE_LIMIT) {
      const oldest = catalogue.keys().next().value;
      if (oldest !== undefined) catalogue.delete(oldest);
    }
    catalogue.set(path, { rows, expires: Date.now() + CATALOGUE_TTL_MS });
    return rows;
  }).finally(() => inFlight.delete(path));
  inFlight.set(path, request);
  return request;
}

/** Warm the first music page while the editor is open. */
export function prefetchTrendingAudiusTracks(): void {
  if (API_BASE_URL) void getTrendingAudiusTracks().catch(() => {});
}

/** Search public Audius tracks through Esogram's Worker proxy. */
export async function searchAudiusTracks(query: string, offset = 0, signal?: AbortSignal): Promise<AudiusTrack[]> {
  const value = query.trim();
  if (!value) return [];
  return fetchCatalogue<AudiusTrack>(
    `/api/music/tracks/search?q=${encodeURIComponent(value)}&limit=25&offset=${offset}`, 'tracks', signal
  );
}

/** Trending tracks from the public Audius catalogue. */
export async function getTrendingAudiusTracks(genre = '', offset = 0, signal?: AbortSignal): Promise<AudiusTrack[]> {
  return fetchCatalogue<AudiusTrack>(
    `/api/music/trending?limit=25&offset=${offset}${genre ? `&genre=${encodeURIComponent(genre)}` : ''}`, 'tracks', signal
  );
}

/** Search Audius artist profiles. */
export async function searchAudiusArtists(query: string): Promise<AudiusArtist[]> {
  const value = query.trim();
  if (!value) return [];
  return fetchCatalogue<AudiusArtist>(
    `/api/music/artists/search?q=${encodeURIComponent(value)}&limit=20`, 'artists'
  );
}

/**
 * The Worker streams the track bytes and handles the private Audius API key.
 * This URL is safe to use in expo-video on Android and iOS.
 */
export function getAudiusStreamUrl(trackId: string): string {
  if (trackId.startsWith('audio-original-')) {
    return `${API_BASE_URL}/api/reels/audio/${encodeURIComponent(trackId)}/stream`;
  }
  return `${API_BASE_URL}/api/music/tracks/${encodeURIComponent(trackId)}/stream`;
}
