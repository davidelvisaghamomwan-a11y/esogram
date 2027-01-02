import type { Story } from './storyData';
import {
  resolveStoryDurationMs,
  STORY_PHOTO_MS,
  STORY_VIDEO_MAX_MS,
} from './storyDuration';

/** A photo or text slide holds the screen for 15 seconds by default. */
export const PHOTO_STORY_MS = STORY_PHOTO_MS;
/** A video Story never plays longer than 1 minute in the viewer. */
export const VIDEO_STORY_MAX_MS = STORY_VIDEO_MAX_MS;

/**
 * How long a slide holds the screen.
 * Photo and text are 15 seconds unless the photo plays a database track (30 seconds).
 * Video uses the real clip length, capped at 60 seconds.
 * Boomerang is a 3 second loop.
 */
export function storyPlaybackDuration(
  story: Pick<Story, 'kind' | 'durationMs' | 'music'> | null | undefined,
  actualVideoMs?: number | null
): number {
  if (!story) return PHOTO_STORY_MS;
  return resolveStoryDurationMs({
    kind: story.kind,
    durationMs: story.durationMs,
    actualDurationMs: story.kind === 'video' ? actualVideoMs : undefined,
    music: story.music,
  });
}
