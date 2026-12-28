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
let musicSearchConfigured = true;

/** False when the Worker has no Audius key and serves local tracks only. */
export function isMusicSearchConfigured(): boolean {
  return musicSearchConfigured;
}

type CatalogueResponse<T extends AudiusTrack | AudiusArtist, F extends 'tracks' | 'artists'> = Partial<Record<F, T[]>> & { audiusConfigured?: boolean };

function fetchCatalogue<T extends AudiusTrack | AudiusArtist>(path: string, field: 'tracks' | 'artists', signal?: AbortSignal): Promise<T[]> {
  if (signal) return apiRequest<CatalogueResponse<T, typeof field>>(path, { signal }, 4000).then((result) => result[field] ?? []);
  const hit = catalogue.get(path);
  if (hit && hit.expires > Date.now()) return Promise.resolve(hit.rows as T[]);
  const pending = inFlight.get(path);
  if (pending) return pending as Promise<T[]>;
  const request = apiRequest<CatalogueResponse<T, typeof field>>(path).then((result) => {
    if (typeof result.audiusConfigured === 'boolean') musicSearchConfigured = result.audiusConfigured;
    const rows = result[field] ?? [];
    catalogue.delete(path);
    if (catalogue.size >= CATALOGUE_CACHE_LIMIT) {
      const oldest = catalogue.keys().next().value;
      if (oldest !== undefined) catalogue.delete(oldest);
    }
    catalogue.set(path, { rows, expires: Date.now() + CATALOGUE_TTL_MS });
    return rows;
  }).catch((err: unknown) => {
    if ((err as { code?: string })?.code === 'music_not_configured') musicSearchConfigured = false;
    throw err;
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


function normalizeAudiusWaveformData(raw: unknown, count = 160): number[] {
  const findNumbers = (value: unknown, depth = 0): number[] => {
    if (depth > 5 || value == null) return [];
    if (Array.isArray(value)) {
      if (value.length && value.every((item) => typeof item === 'number' && Number.isFinite(item))) {
        return value as number[];
      }
      if (value.length && value.every((item) => item && typeof item === 'object')) {
        return value.map((item) => {
          const row = item as Record<string, unknown>;
          return Number(row.peak ?? row.amplitude ?? row.value ?? row.max ?? row.rms);
        }).filter(Number.isFinite);
      }
      return [];
    }
    if (typeof value !== 'object') return [];
    const object = value as Record<string, unknown>;
    for (const field of ['peaks', 'waveform', 'samples', 'amplitudes', 'values', 'data', 'envelope']) {
      const found = findNumbers(object[field], depth + 1);
      if (found.length) return found;
    }
    return [];
  };
  const values = findNumbers(raw).map((value) => Math.abs(value)).filter(Number.isFinite);
  const maximum = values.reduce((largest, value) => Math.max(largest, value), 0);
  if (!values.length || maximum <= 0) return [];
  return Array.from({ length: count }, (_, index) => {
    const from = Math.floor(index * values.length / count);
    const to = Math.max(from + 1, Math.floor((index + 1) * values.length / count));
    let peak = 0;
    for (let cursor = from; cursor < Math.min(values.length, to); cursor += 1) {
      peak = Math.max(peak, values[cursor]);
    }
    return Math.max(0, Math.min(1, peak / maximum));
  });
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

  let peaks: number[] = [];
  try {
    const result = await apiRequest<{ available?: boolean; peaks?: number[] }>(
      `/api/music/tracks/${encodeURIComponent(id)}/waveform`,
      undefined,
      8000
    );
    if (result.available && Array.isArray(result.peaks)) {
      peaks = result.peaks.filter((peak) => typeof peak === 'number' && Number.isFinite(peak)).slice(0, 200);
    }
  } catch {
    // The branch APK may be used before its matching Worker route is deployed.
  }

  if (peaks.length < 8) {
    const paths = [
      `https://api.audius.co/v1/tracks/${encodeURIComponent(id)}/waveform?app_name=esogram`,
      `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(id)}/waveform?app_name=esogram`,
    ];
    for (const url of paths) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
        if (!response.ok) continue;
        const payload = await response.json() as { data?: unknown };
        peaks = normalizeAudiusWaveformData(payload?.data ?? payload);
        if (peaks.length >= 8) break;
      } catch {
        // Try the public discovery node if the primary endpoint is unavailable.
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  if (peaks.length >= 8) {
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
