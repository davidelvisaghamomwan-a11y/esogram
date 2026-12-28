import type { Story } from './storyData';

/**
 * How long a slide holds the screen. Photos and text show for 15 seconds;
 * a boomerang is a short loop; a video plays its own saved length, capped
 * at the 1-minute Story limit.
 */
export function storyPlaybackDuration(story: Pick<Story, 'kind' | 'durationMs' | 'music'> | null | undefined): number {
  if (!story) return 15000;
  if (story.kind === 'boomerang') return 3000;
  if (story.kind !== 'video') return 15000;
  const duration = Number(story.durationMs);
  return Number.isFinite(duration) && duration > 0 ? Math.max(1000, Math.min(60000, duration)) : 60000;
}
