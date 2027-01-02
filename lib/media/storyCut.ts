import {
  STORY_PHOTO_DB_MUSIC_SECONDS,
  STORY_PHOTO_SECONDS,
  STORY_VIDEO_MAX_SECONDS,
} from '../storyDuration';

export { STORY_PHOTO_SECONDS, STORY_PHOTO_DB_MUSIC_SECONDS };
export const STORY_VIDEO_SECONDS = STORY_VIDEO_MAX_SECONDS;

export function storyDuration(
  type: 'photo' | 'image' | 'video',
  duration: number,
  options?: { databaseMusic?: boolean }
): number {
  if (type === 'video') return Math.min(STORY_VIDEO_SECONDS, duration);
  return options?.databaseMusic ? STORY_PHOTO_DB_MUSIC_SECONDS : STORY_PHOTO_SECONDS;
}

export function storyCutNotice(
  type: 'photo' | 'image' | 'video',
  duration: number,
  options?: { databaseMusic?: boolean }
): string | null {
  if (type !== 'video') return options?.databaseMusic ? '30s' : '15s';
  return duration > STORY_VIDEO_SECONDS ? 'Trimmed to 1:00 for Story' : null;
}

/** A Story-only view of a clip. The editor keeps the original source and Post edits. */
export function storyClip<T extends { type: 'photo' | 'video'; sourceDuration: number; start: number; end: number; initialSpeed?: number; editSpeed?: number }>(clip: T): T {
  return { ...clip, start: 0, end: storyDuration(clip.type, clip.sourceDuration), initialSpeed: 1, editSpeed: undefined };
}
