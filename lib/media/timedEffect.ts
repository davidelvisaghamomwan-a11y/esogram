import type { EditorClip, TimedClipEffect } from '@/src/types/create';
import { normalizeEffectStrength } from './effectStrength';
import { resolvePlaybackSpeed } from './playbackSpeed';
import { clipCurveClock } from './clipCurveTiming';

/** Resolve old projects' full-clip camera effect and intersect edits with the current trim. */
export function clipEffects(clip: EditorClip, fallback: { id: string; strength: number } | null): TimedClipEffect[] {
  const legacy = clip.effect === undefined ? fallback && { ...fallback, start: clip.start, end: clip.end } : clip.effect;
  const effects = clip.effects ?? (legacy ? [legacy] : []);
  return effects.flatMap((effect) => {
    if (!effect || typeof effect.id !== 'string' || !effect.id || effect.id === 'normal' ||
        !Number.isFinite(effect.start) || !Number.isFinite(effect.end)) return [];
    const start = Math.max(clip.start, effect.start);
    const end = Math.min(clip.end, effect.end);
    return end > start ? [{ id: effect.id, strength: normalizeEffectStrength(effect.strength), start, end }] : [];
  }).sort((a, b) => a.start - b.start);
}

export function clipEffect(clip: EditorClip, fallback: { id: string; strength: number } | null): TimedClipEffect | null {
  return clipEffects(clip, fallback)[0] ?? null;
}

/** Apply one range, retaining the portions of other effects outside that range. */
export function replaceTimedEffect(effects: TimedClipEffect[], selectedIndex: number, replacement: TimedClipEffect | null): TimedClipEffect[] {
  const remaining = effects.flatMap((effect, index) => {
    if (index === selectedIndex) return [];
    if (!replacement || effect.end <= replacement.start || effect.start >= replacement.end) return [effect];
    return [
      ...(effect.start < replacement.start ? [{ ...effect, end: replacement.start }] : []),
      ...(effect.end > replacement.end ? [{ ...effect, start: replacement.end }] : []),
    ];
  });
  if (replacement && replacement.end > replacement.start) remaining.push(replacement);
  return remaining.sort((a, b) => a.start - b.start);
}

/** Editing a trimmed clip must not erase the selected effect outside its visible bounds. */
export function replaceClipEffect(clip: EditorClip, effects: TimedClipEffect[], selectedIndex: number, replacement: TimedClipEffect | null): TimedClipEffect[] {
  const selected = effects[selectedIndex];
  const preserved = effects.filter((_, index) => index !== selectedIndex);
  if (selected && selected.start < clip.start) preserved.push({ ...selected, end: clip.start });
  if (selected && selected.end > clip.end) preserved.push({ ...selected, start: clip.end });
  return replaceTimedEffect(preserved, -1, replacement);
}

/** Effect layers use output time; each video keeps its own source-time bounds. */
export function effectTimelineWindows(clips: EditorClip[], speed: number, fallback: { id: string; strength: number } | null) {
  let cursor = 0;
  return clips.flatMap((clip) => {
    const rate = resolvePlaybackSpeed(speed, clip.type === 'video' ? clip.initialSpeed : undefined,
      clip.type === 'video' ? clip.editSpeed : undefined);
    const curve = clipCurveClock(clip, speed);
    const effects = clip.type === 'video' ? clipEffects(clip, fallback) : [];
    const outputAt = (source: number) => curve ? curve.atSource(source * 1000).outputMs / 1000 : (source - clip.start) / rate;
    const window = effects.map((effect) => ({
      id: effect.id, strength: effect.strength,
      start: cursor + outputAt(effect.start),
      end: cursor + outputAt(effect.end),
    }));
    cursor += curve ? curve.durationMs / 1000 : Math.max(0, clip.end - clip.start) / rate;
    return window;
  });
}

/** Find the selected effect at a source position, with an exclusive end. */
export function clipEffectAt(clip: EditorClip, fallback: { id: string; strength: number } | null, sourceTime: number) {
  return clipEffects(clip, fallback).find((effect) => sourceTime >= effect.start && sourceTime < effect.end) ?? null;
}
