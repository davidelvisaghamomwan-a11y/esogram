import type { EditorClip } from '@/src/types/create';

/** Timeline coordinates of one carousel slide, measured in output seconds. */
export function mixedSlideSpan(clips: EditorClip[], index: number, speed: number,
  outputDuration?: (clip: EditorClip, speed: number) => number): { start: number; end: number } {
  if (!Number.isInteger(index) || index < 0 || index >= clips.length || !Number.isFinite(speed) || speed <= 0) {
    throw new Error('Invalid carousel slide.');
  }
  if (!outputDuration && clips.some((clip) => clip.speedCurve !== undefined)) throw new Error('Curve timing is required for this carousel.');
  const length = (clip: EditorClip) => Math.max(0, outputDuration ? outputDuration(clip, speed) : (clip.end - clip.start) / Math.max(0.25, Math.min(4,
    speed * (clip.type === 'video' ? (clip.initialSpeed ?? 1) * (clip.editSpeed ?? 1) : 1))));
  const start = clips.slice(0, index).reduce((sum, clip) => sum + length(clip), 0);
  return { start, end: start + length(clips[index]) };
}

/** Shift visible timeline layers into a slide's local time before rendering it. */
export function localSlideLayers<T extends { start: number; end: number }>(layers: T[], span: { start: number; end: number }): T[] {
  return layers.flatMap((layer) => {
    const start = Math.max(layer.start, span.start);
    const end = Math.min(layer.end, span.end);
    return end > start ? [{ ...layer, start: start - span.start, end: end - span.start }] : [];
  });
}
