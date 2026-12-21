/**
 * Lightweight resume timing marks. They add no work to the render path: one
 * timestamp on the AppState change and one after the next painted frame.
 */
export type ResumeSnapshot = {
  backgroundMs: number;
  activeAt: number | null;
  firstFrameMs: number | null;
  phases: Record<string, number>;
};

let backgroundAt: number | null = null;
let activeAt: number | null = null;
let backgroundMs = 0;
let firstFrameMs: number | null = null;
let phases: Record<string, number> = {};

export function markResumeBackground() {
  backgroundAt = Date.now();
}

export function markResumeActive() {
  activeAt = Date.now();
  backgroundMs = backgroundAt === null ? 0 : Math.max(0, activeAt - backgroundAt);
  backgroundAt = null;
  firstFrameMs = null;
  phases = {};
}

export function markResumePhase(label: string) {
  if (activeAt === null) return;
  phases[label] = Date.now() - activeAt;
}

export function markResumeFrame() {
  if (activeAt === null) return;
  firstFrameMs = Date.now() - activeAt;
  console.info(
    `[resume] background=${backgroundMs}ms activeToFirstFrame=${firstFrameMs}ms` +
    (Object.keys(phases).length ? ` phases=${JSON.stringify(phases)}` : '')
  );
}

export function getResumeSnapshot(): ResumeSnapshot {
  return { backgroundMs, activeAt, firstFrameMs, phases: { ...phases } };
}
