/**
 * Photo music timing shared by the editor, photo posts, photo stories and the
 * players.
 *
 * A photo with music plays for 15 seconds at most: the selected 15 s segment
 * that starts at `startTime`. When the song is shorter than 15 s, the whole
 * song plays from the start. Videos keep their own music timing.
 */
export const PHOTO_MUSIC_MAX_SECONDS = 15;

export type PhotoMusicSelection = {
  /** Start of the selected clip in the song, in seconds. */
  startTime: number;
  /** Length of the selected clip in seconds, 15 s at most. */
  duration: number;
};

const roundMs = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Clamp a start time and duration to the photo music window.
 *
 * `trackDuration` is the full song length in seconds, when known. A song that
 * is 15 s or shorter always plays in full from 0. A longer song plays 15 s and
 * the start can move from 0 to `trackDuration - 15`.
 */
export function photoMusicSelection(
  trackDuration?: number | null,
  startTime?: number | null
): PhotoMusicSelection {
  const total = Number(trackDuration);
  const wanted = Number(startTime);
  const start = Number.isFinite(wanted) ? Math.max(0, wanted) : 0;
  if (Number.isFinite(total) && total > 0) {
    if (total <= PHOTO_MUSIC_MAX_SECONDS) {
      return { startTime: 0, duration: roundMs(Math.max(1, total)) };
    }
    const maxStart = Math.max(0, total - PHOTO_MUSIC_MAX_SECONDS);
    return {
      startTime: roundMs(Math.min(start, maxStart)),
      duration: PHOTO_MUSIC_MAX_SECONDS,
    };
  }
  return { startTime: roundMs(start), duration: PHOTO_MUSIC_MAX_SECONDS };
}

/** Largest start time the trim control offers for the song, in seconds. */
export function photoMusicMaxStart(trackDuration?: number | null): number {
  const total = Number(trackDuration);
  if (!Number.isFinite(total) || total <= PHOTO_MUSIC_MAX_SECONDS) return 0;
  return Math.floor((total - PHOTO_MUSIC_MAX_SECONDS) * 10) / 10;
}

/** Selected photo music clip length in milliseconds. */
export function photoMusicDurationMs(
  trackDuration?: number | null,
  startTime?: number | null
): number {
  return Math.round(photoMusicSelection(trackDuration, startTime).duration * 1000);
}

/** Story display time in seconds for a photo with music. */
export function photoMusicStorySeconds(
  trackDuration?: number | null,
  startTime?: number | null
): number {
  return photoMusicSelection(trackDuration, startTime).duration;
}

/** The selected music clip as a start time and a length in milliseconds. */
export function photoMusicWindowMs(
  trackDuration?: number | null,
  startTime?: number | null
): { startMs: number; durationMs: number } {
  const selection = photoMusicSelection(trackDuration, startTime);
  return {
    startMs: Math.round(selection.startTime * 1000),
    durationMs: Math.round(selection.duration * 1000),
  };
}
