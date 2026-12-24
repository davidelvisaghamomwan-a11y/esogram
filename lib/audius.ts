import AsyncStorage from '@react-native-async-storage/async-storage';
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


const WAVEFORM_CACHE_PREFIX = 'esogram:audius-waveform:v1:';
const WAVEFORM_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const waveformMemoryCache = new Map<string, { peaks: number[]; expiresAt: number }>();

/** Fetch Audius' precomputed waveform envelope through the Esogram Worker. */
export async function fetchAudiusWaveformPeaks(trackId: string): Promise<number[]> {
  const id = String(trackId ?? '').trim();
  if (!id || id.startsWith('audio-original-')) return [];
  const now = Date.now();
  const memory = waveformMemoryCache.get(id);
  if (memory && memory.expiresAt > now) return memory.peaks;

  const key = `${WAVEFORM_CACHE_PREFIX}${id}`;
  try {
    const stored = await AsyncStorage.getItem(key);
    if (stored) {
      const parsed = JSON.parse(stored) as { peaks?: unknown; savedAt?: number };
      if (Array.isArray(parsed.peaks) && parsed.peaks.length >= 8 &&
          parsed.peaks.every((peak) => typeof peak === 'number' && Number.isFinite(peak)) &&
          typeof parsed.savedAt === 'number' && now - parsed.savedAt < WAVEFORM_CACHE_TTL_MS) {
        const peaks = parsed.peaks as number[];
        waveformMemoryCache.set(id, { peaks, expiresAt: now + WAVEFORM_CACHE_TTL_MS });
        return peaks;
      }
    }
  } catch {
    // Cache corruption or unavailable storage must not block trimming.
  }

  const result = await apiRequest<{ available?: boolean; peaks?: number[] }>(
    `/api/music/tracks/${encodeURIComponent(id)}/waveform`,
    undefined,
    15000
  );
  const peaks = Array.isArray(result.peaks)
    ? result.peaks.filter((peak) => typeof peak === 'number' && Number.isFinite(peak)).slice(0, 200)
    : [];
  if (result.available && peaks.length >= 8) {
    waveformMemoryCache.set(id, { peaks, expiresAt: now + WAVEFORM_CACHE_TTL_MS });
    try {
      await AsyncStorage.setItem(key, JSON.stringify({ peaks, savedAt: now }));
    } catch {
      // Device cache is best-effort; the Worker can serve the cached envelope again.
    }
    return peaks;
  }
  waveformMemoryCache.set(id, { peaks: [], expiresAt: now + 60_000 });
  return [];
}
