import type { Story } from './storyData';

/** A photo or text slide holds the screen for 15 seconds by default. */
export const PHOTO_STORY_MS = 15_000;
/** A video Story never plays longer than 1 minute in the viewer. */
export const VIDEO_STORY_MAX_MS = 60_000;

/** A saved duration counts only when it is a real number of seconds in range. */
function validMs(value: unknown): number | null {
  const ms = Number(value);
  return Number.isFinite(ms) && ms >= 1000 ? ms : null;
}

/**
 * How long a slide holds the screen.
 * - Photo and text: 15 seconds, or an explicit valid per-story duration.
 * - Video: the actual clip length, capped at 60 seconds. Until the player
 *   reports the real length, use the saved length, also capped at 60 seconds.
 * - Boomerang: a short 3 second loop.
 */
export function storyPlaybackDuration(
  story: Pick<Story, 'kind' | 'durationMs' | 'music'> | null | undefined,
  actualVideoMs?: number | null
): number {
  if (!story) return PHOTO_STORY_MS;
  if (story.kind === 'boomerang') return 3000;
  if (story.kind === 'video') {
    const actual = validMs(actualVideoMs);
    if (actual !== null) return Math.min(VIDEO_STORY_MAX_MS, actual);
    const saved = validMs(story.durationMs);
    return saved !== null ? Math.min(VIDEO_STORY_MAX_MS, saved) : VIDEO_STORY_MAX_MS;
  }
  const saved = validMs(story.durationMs);
  return saved !== null ? Math.min(VIDEO_STORY_MAX_MS, saved) : PHOTO_STORY_MS;
}
