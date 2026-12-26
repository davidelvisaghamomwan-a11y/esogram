import type { Story } from './storyData';

/**
 * How long a slide holds the screen when it is not a video. Photos and text
 * show for 10 seconds; a boomerang is a short loop; a video
 * plays its own saved length (the viewer follows the real player time).
 */
export function storyPlaybackDuration(story: Pick<Story, 'kind' | 'durationMs' | 'music'> | null | undefined): number {
  if (!story) return 10000;
  if (story.kind === 'boomerang') return 3000;
  if (story.kind !== 'video') return 10000;
  const duration = Number(story.durationMs);
  return Number.isFinite(duration) && duration > 0 ? Math.max(1000, Math.min(60000, duration)) : 15000;
}
