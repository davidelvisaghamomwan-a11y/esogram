import type { NormalizedTransform, PhotoLayer, LayerKeyframe } from './layers';

export type AnimatedLayer = PhotoLayer & { keyframes?: LayerKeyframe[] };

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const finite = (value: number, name: string) => {
  if (!Number.isFinite(value)) throw new Error(`Keyframe ${name} must be finite.`);
  return value;
};

/** Sort keyframes and collapse duplicate timestamps deterministically (last entry wins). */
export function normalizeLayerKeyframes(keyframes: LayerKeyframe[]): LayerKeyframe[] {
  const byTime = new Map<number, LayerKeyframe>();
  for (const frame of keyframes) {
    const timeMs = finite(frame.timeMs, 'time');
    if (timeMs < 0) throw new Error('Keyframe time cannot be negative.');
    const next: LayerKeyframe = { ...frame, timeMs };
    if (next.easing !== undefined && !['linear', 'ease-in', 'ease-out', 'ease-in-out'].includes(next.easing)) {
      throw new Error('Keyframe easing must be linear, ease-in, ease-out, or ease-in-out.');
    }
    for (const key of ['x', 'y', 'scale', 'rotation', 'opacity'] as const) {
      if (next[key] !== undefined) finite(next[key]!, key);
    }
    if (next.scale !== undefined && next.scale <= 0) throw new Error('Keyframe scale must be greater than zero.');
    if (next.opacity !== undefined && (next.opacity < 0 || next.opacity > 1)) {
      throw new Error('Keyframe opacity must be between zero and one.');
    }
    byTime.set(timeMs, next);
  }
  return [...byTime.values()].sort((a, b) => a.timeMs - b.timeMs);
}

function ease(t: number, mode: LayerKeyframe['easing'] = 'linear') {
  if (mode === 'ease-in') return t * t;
  if (mode === 'ease-out') return 1 - (1 - t) * (1 - t);
  if (mode === 'ease-in-out') return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  return t;
}

function shortestAngle(from: number, to: number) {
  return ((to - from + 540) % 360) - 180;
}

/** Resolve one layer's transform at a video timestamp, interpolating between adjacent keyframes. */
export function evaluateLayerTransform(
  base: NormalizedTransform,
  keyframes: LayerKeyframe[] | undefined,
  timeMs: number,
): NormalizedTransform {
  finite(timeMs, 'playhead time');
  if (!keyframes?.length) return { ...base };
  const frames = normalizeLayerKeyframes(keyframes);
  if (!frames.length) return { ...base };
  const valueAt = (frame: LayerKeyframe, key: 'x' | 'y' | 'scale' | 'rotation' | 'opacity') =>
    frame[key] ?? base[key];
  if (timeMs <= frames[0].timeMs) {
    const f = frames[0];
    return { ...base, x: valueAt(f, 'x'), y: valueAt(f, 'y'), scale: valueAt(f, 'scale'),
      rotation: valueAt(f, 'rotation'), opacity: valueAt(f, 'opacity') };
  }
  const last = frames[frames.length - 1];
  if (timeMs >= last.timeMs) {
    return { ...base, x: valueAt(last, 'x'), y: valueAt(last, 'y'), scale: valueAt(last, 'scale'),
      rotation: valueAt(last, 'rotation'), opacity: valueAt(last, 'opacity') };
  }
  let rightIndex = frames.findIndex(frame => frame.timeMs >= timeMs);
  if (rightIndex <= 0) rightIndex = 1;
  const left = frames[rightIndex - 1], right = frames[rightIndex];
  const raw = (timeMs - left.timeMs) / Math.max(1, right.timeMs - left.timeMs);
  const t = ease(clamp(raw, 0, 1), left.easing);
  const interpolate = (key: 'x' | 'y' | 'scale' | 'rotation' | 'opacity') => {
    const a = valueAt(left, key), b = valueAt(right, key);
    if (key === 'rotation') return a + shortestAngle(a, b) * t;
    return a + (b - a) * t;
  };
  return { ...base, x: interpolate('x'), y: interpolate('y'), scale: interpolate('scale'),
    rotation: interpolate('rotation'), opacity: interpolate('opacity') };
}

/** Return immutable layers with transforms resolved for a given preview/export timestamp. */
export function evaluateAnimatedLayers(layers: PhotoLayer[], timeMs: number): PhotoLayer[] {
  return layers.map(layer => ({
    ...layer,
    ...evaluateLayerTransform(layer, layer.keyframes, timeMs),
    keyframes: layer.keyframes,
  })) as PhotoLayer[];
}
