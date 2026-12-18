export type AnimationFrameSample = { startMs: number; endMs: number };

/** Generate bounded, deterministic frame windows for native overlay compositing. */
export function buildAnimationFrameSamples(durationMs: number, fps = 15): AnimationFrameSample[] {
  if (!Number.isFinite(durationMs) || durationMs <= 0) throw new Error('Animation duration must be positive.');
  if (!Number.isInteger(fps) || fps < 1 || fps > 30) throw new Error('Animation frame rate must be between 1 and 30.');
  const frameMs = 1000 / fps;
  const samples: AnimationFrameSample[] = [];
  for (let startMs = 0; startMs < durationMs; startMs += frameMs) {
    samples.push({ startMs, endMs: Math.min(durationMs, startMs + frameMs) });
  }
  return samples;
}
