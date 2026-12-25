import type { Story } from './storyData';

/** Use each saved Story's duration, including older Stories with shorter times. */
export function storyPlaybackDuration(story: Pick<Story, 'kind' | 'durationMs'> | null | undefined): number {
  if (!story) return 5000;
  const fallback = story.kind === 'boomerang' ? 3000 : story.kind === 'video' ? 15000 : 5000;
  const maximum = story.kind === 'video' || story.kind === 'boomerang' ? 60000 : 15000;
  const duration = Number(story.durationMs);
  return Number.isFinite(duration) && duration > 0 ? Math.max(1000, Math.min(maximum, duration)) : fallback;
}
