/**
 * Shared helpers for playing a chosen soundtrack.
 *
 * Audius tracks stream through the Worker. Bundled sample rows (used when the
 * catalogue cannot be reached) carry their own preview URL instead. Both map to
 * one URL here, so every screen plays the same track.
 */
import { getAudiusStreamUrl } from './audius';
import { isApiConfigured } from './config';
import { MOCK_AUDIO } from './mockAll';

export type PlayableTrack = {
  id?: string | null;
  previewUrl?: string | null;
};

/** Returns the stream URL for a track, or null when it cannot be played. */
export function getTrackStreamUrl(track: PlayableTrack | string | null | undefined): string | null {
  if (!track) return null;
  const id = typeof track === 'string' ? track : track.id?.trim();
  const previewUrl = typeof track === 'string' ? null : track.previewUrl;
  if (previewUrl) return previewUrl;
  if (!id) return null;
  // Demo rows use short ids such as "789"; they play their own sample file.
  const sample = MOCK_AUDIO.find((item) => item.id === id);
  if (sample?.previewUrl) return sample.previewUrl;
  if (!isApiConfigured) return null;
  return getAudiusStreamUrl(id);
}

/** Keeps an editor level (0 to 1) valid, including an intentional zero. */
export function clampVolume(value: unknown, fallback = 1): number {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(1, number));
}
