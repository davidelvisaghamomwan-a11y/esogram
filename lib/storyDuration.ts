/**
 * How long a Story stays on screen.
 * The viewer, the editor trim and the upload clamp all read these numbers.
 */

/** Photo or text story with no database track. */
export const STORY_PHOTO_MS = 15_000;
/** Photo story whose soundtrack is a track from our database. Cut to this even if the song is longer. */
export const STORY_PHOTO_DB_MUSIC_MS = 30_000;
/** A video story never plays longer than one minute. */
export const STORY_VIDEO_MAX_MS = 60_000;

export const STORY_PHOTO_SECONDS = STORY_PHOTO_MS / 1000;
export const STORY_PHOTO_DB_MUSIC_SECONDS = STORY_PHOTO_DB_MUSIC_MS / 1000;
export const STORY_VIDEO_MAX_SECONDS = STORY_VIDEO_MAX_MS / 1000;

export type StoryMusicMeta = {
  /**
   * True only when this track comes from our database catalogue.
   * Original audio and a music label with no flag stay on the photo duration.
   */
  fromDatabase?: boolean;
  duration?: number;
};

export type StoryDurationInput = {
  kind?: string | null;
  durationMs?: number | null;
  /** Player-reported video length in milliseconds, when known. */
  actualDurationMs?: number | null;
  music?: StoryMusicMeta | null;
};

function validMs(value: unknown): number | null {
  const ms = Number(value);
  return Number.isFinite(ms) && ms >= 1000 ? ms : null;
}

/** Database catalogue music. Presence of a music object is not enough. */
export function isDatabaseStoryMusic(music: StoryMusicMeta | null | undefined): boolean {
  return music?.fromDatabase === true;
}

/**
 * Effective on-screen length for one story item.
 * - Photo or text, no database music: 15 seconds. A shorter saved duration does not win.
 * - Photo with database music: 30 seconds.
 * - Video: the real length, capped at 60 seconds. Until the player reports it, the saved length, also capped.
 * - Boomerang: 3 seconds.
 */
export function resolveStoryDurationMs(item: StoryDurationInput | null | undefined): number {
  if (item?.kind === 'boomerang') return 3000;
  if (item?.kind === 'video') {
    const actual = validMs(item.actualDurationMs);
    if (actual !== null) return Math.min(STORY_VIDEO_MAX_MS, actual);
    const saved = validMs(item.durationMs);
    return saved !== null ? Math.min(STORY_VIDEO_MAX_MS, saved) : STORY_VIDEO_MAX_MS;
  }
  if (item?.kind === 'photo' && isDatabaseStoryMusic(item.music)) return STORY_PHOTO_DB_MUSIC_MS;
  return STORY_PHOTO_MS;
}

/**
 * Progress for a video story. `positionSeconds` and `durationSeconds` are player times.
 * A clip longer than 60 seconds advances at the cap; a shorter clip waits for playback to finish.
 */
export function storyVideoPlayback(
  positionSeconds: number,
  durationSeconds: number
): { progress: number; advance: boolean } {
  if (!(durationSeconds > 0) || !Number.isFinite(positionSeconds)) return { progress: 0, advance: false };
  const cap = STORY_VIDEO_MAX_SECONDS;
  const effective = Math.min(durationSeconds, cap);
  const progress = Math.min(1, Math.max(0, positionSeconds / effective));
  const advance = durationSeconds > cap && positionSeconds >= cap;
  return { progress, advance };
}
