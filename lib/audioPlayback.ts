/**
 * Shared helpers for playing a chosen soundtrack.
 *
 * Every track streams from the global Audius catalogue through the Worker.
 */
import { getAudiusStreamUrl } from './audius';
import { isApiConfigured } from './config';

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
  if (!isApiConfigured) return null;
  return getAudiusStreamUrl(id);
}

/**
 * The editor always streams catalogue songs through the Worker so the URL is
 * stable and supports Range requests. A saved track may still hold an old
 * direct preview URL that expired; only original audio needs that URL.
 */
export function editorMusicStreamUrl(track: (PlayableTrack & { isOriginal?: boolean }) | null | undefined): string | null {
  if (!track) return null;
  const id = track.id?.trim();
  if (!track.isOriginal && id && isApiConfigured) return getAudiusStreamUrl(id);
  if (track.previewUrl) return track.previewUrl;
  if (id && isApiConfigured) return getAudiusStreamUrl(id);
  return null;
}

/** Keeps an editor level (0 to 1) valid, including an intentional zero. */
export function clampVolume(value: unknown, fallback = 1): number {
  if (value === undefined || value === null || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(1, number));
}
