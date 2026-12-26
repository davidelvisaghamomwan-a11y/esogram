export const STORY_PHOTO_SECONDS = 15;
export const STORY_VIDEO_SECONDS = 60;

export function storyDuration(type: 'photo' | 'image' | 'video', duration: number): number {
  return type === 'video' ? Math.min(STORY_VIDEO_SECONDS, duration) : STORY_PHOTO_SECONDS;
}

export function storyCutNotice(type: 'photo' | 'image' | 'video', duration: number): string | null {
  if (type !== 'video') return '15s';
  return duration > STORY_VIDEO_SECONDS ? 'Trimmed to 1:00 for Story' : null;
}

/** A Story-only view of a clip. The editor keeps the original source and Post edits. */
export function storyClip<T extends { type: 'photo' | 'video'; sourceDuration: number; start: number; end: number; initialSpeed?: number; editSpeed?: number }>(clip: T): T {
  return { ...clip, start: 0, end: storyDuration(clip.type, clip.sourceDuration), initialSpeed: 1, editSpeed: undefined };
}
