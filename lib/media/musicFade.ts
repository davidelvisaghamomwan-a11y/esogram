export const MUSIC_FADE_OPTIONS = [0, 0.5, 1, 2, 3] as const;
export const MAX_MUSIC_FADE_SECONDS = 5;
export const DEFAULT_MUSIC_FADE_SECONDS = 0;

export function normalizeMusicFade(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_MUSIC_FADE_SECONDS;
  return Math.max(0, Math.min(MAX_MUSIC_FADE_SECONDS, Math.round(value * 10) / 10));
}

/** Gain between 0 and 1 for added music at a timeline time, in seconds. */
export function musicFadeGain(timeSeconds: number, durationSeconds: number, fadeInSeconds: number, fadeOutSeconds: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 1;
  const time = Number.isFinite(timeSeconds) ? Math.min(Math.max(timeSeconds, 0), durationSeconds) : 0;
  const fadeIn = normalizeMusicFade(fadeInSeconds);
  const fadeOut = normalizeMusicFade(fadeOutSeconds);
  const inGain = fadeIn > 0 ? Math.min(1, time / fadeIn) : 1;
  const outGain = fadeOut > 0 ? Math.min(1, (durationSeconds - time) / fadeOut) : 1;
  return Math.max(0, Math.min(inGain, outGain));
}

export function musicFadeLabel(seconds: number): string {
  const value = normalizeMusicFade(seconds);
  if (value <= 0) return 'Off';
  return `${value}s`;
}
