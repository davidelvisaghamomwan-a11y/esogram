import { apiRequest } from './api';
import { API_BASE_URL } from './config';

export type AudiusTrack = {
  id: string;
  name: string;
  artist: string;
  artworkUrl: string | null;
  duration: number;
};

export type AudiusArtist = {
  id: string;
  name: string;
  handle: string;
  artworkUrl: string | null;
};

type TrackListResponse = { tracks: AudiusTrack[] };
type ArtistListResponse = { artists: AudiusArtist[] };

/** Search public Audius tracks through Esogram's Worker proxy. */
export async function searchAudiusTracks(query: string, offset = 0): Promise<AudiusTrack[]> {
  const value = query.trim();
  if (!value) return [];
  const result = await apiRequest<TrackListResponse>(
    `/api/music/tracks/search?q=${encodeURIComponent(value)}&limit=25&offset=${offset}`
  );
  return result.tracks ?? [];
}

/** Trending tracks from the public Audius catalogue. */
export async function getTrendingAudiusTracks(genre = '', offset = 0): Promise<AudiusTrack[]> {
  const result = await apiRequest<TrackListResponse>(
    `/api/music/trending?limit=25&offset=${offset}${genre ? `&genre=${encodeURIComponent(genre)}` : ''}`
  );
  return result.tracks ?? [];
}

/** Search Audius artist profiles. */
export async function searchAudiusArtists(query: string): Promise<AudiusArtist[]> {
  const value = query.trim();
  if (!value) return [];
  const result = await apiRequest<ArtistListResponse>(
    `/api/music/artists/search?q=${encodeURIComponent(value)}&limit=20`
  );
  return result.artists ?? [];
}

/**
 * The Worker streams the track bytes and handles the private Audius API key.
 * This URL is safe to use in expo-video on Android and iOS.
 */
export function getAudiusStreamUrl(trackId: string): string {
  return `${API_BASE_URL}/api/music/tracks/${encodeURIComponent(trackId)}/stream`;
}
