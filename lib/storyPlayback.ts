import type { Story } from './storyData';

/** Use each saved Story's duration, including older Stories with shorter times. */
export function storyPlaybackDuration(story: Pick<Story, 'kind' | 'durationMs' | 'music'> | null | undefined): number {
  if (!story) return 5000;
  if (story.kind === 'boomerang') return 3000;
  const fallback = story.kind === 'video' ? 15000 : story.music?.duration ? Math.max(1000, Math.min(15000, story.music.duration * 1000)) : 5000;
  const maximum = story.kind === 'video' ? 60000 : 15000;
  const duration = Number(story.durationMs);
  return Number.isFinite(duration) && duration > 0 ? Math.max(1000, Math.min(maximum, duration)) : fallback;
}
