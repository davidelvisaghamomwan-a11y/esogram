import type { EditorClip, TimedClipEffect } from '@/src/types/create';
import { normalizeEffectStrength } from './effectStrength';
import { resolvePlaybackSpeed } from './playbackSpeed';
import { clipCurveClock } from './clipCurveTiming';

/** Resolve old projects' full-clip camera effect and intersect edits with the current trim. */
export function clipEffect(clip: EditorClip, fallback: { id: string; strength: number } | null): TimedClipEffect | null {
  const effect = clip.effect === undefined
    ? fallback && { ...fallback, start: clip.start, end: clip.end }
    : clip.effect;
  if (!effect || typeof effect.id !== 'string' || !effect.id || effect.id === 'normal' ||
      !Number.isFinite(effect.start) || !Number.isFinite(effect.end)) return null;
  const start = Math.max(clip.start, effect.start);
  const end = Math.min(clip.end, effect.end);
  return end > start ? { id: effect.id, strength: normalizeEffectStrength(effect.strength), start, end } : null;
}

/** Effect layers use output time; each video keeps its own source-time bounds. */
export function effectTimelineWindows(clips: EditorClip[], speed: number, fallback: { id: string; strength: number } | null) {
  let cursor = 0;
  return clips.flatMap((clip) => {
    const rate = resolvePlaybackSpeed(speed, clip.type === 'video' ? clip.initialSpeed : undefined,
      clip.type === 'video' ? clip.editSpeed : undefined);
    const curve = clipCurveClock(clip, speed);
    const effect = clip.type === 'video' ? clipEffect(clip, fallback) : null;
    const outputAt = (source: number) => curve ? curve.atSource(source * 1000).outputMs / 1000 : (source - clip.start) / rate;
    const window = effect ? [{
      id: effect.id, strength: effect.strength,
      start: cursor + outputAt(effect.start),
      end: cursor + outputAt(effect.end),
    }] : [];
    cursor += curve ? curve.durationMs / 1000 : Math.max(0, clip.end - clip.start) / rate;
    return window;
  });
}

/** Find the selected effect at a source position, with an exclusive end. */
export function clipEffectAt(clip: EditorClip, fallback: { id: string; strength: number } | null, sourceTime: number) {
  const effect = clipEffect(clip, fallback);
  return effect && sourceTime >= effect.start && sourceTime < effect.end ? effect : null;
}
