/**
 * AutoCut presets and deterministic cut plans for the video editor.
 *
 * A plan is non-destructive: it never trims or replaces the source file. The
 * preview loops through the active segment, and the publish pipeline receives
 * the plan with the post metadata.
 */

export type AutoCutPresetId = "original" | "beat_15s" | "fast_punch" | "slow_cinematic";

export interface AutoCutSegment {
  id: string;
  startMs: number;
  endMs: number;
  playbackRate: number;
  transition: "cut" | "punch_zoom" | "crossfade";
}

export interface AutoCutPlan {
  presetId: AutoCutPresetId;
  segments: AutoCutSegment[];
  maxDurationMs: number;
}

export const AUTOCUT_MAX_BUDGET_MS = 30_000;

export const AUTOCUT_PRESETS: ReadonlyArray<{
  id: AutoCutPresetId;
  labelKey: string;
  defaultDurationMs: number;
}> = [
  { id: "beat_15s", labelKey: "editor.autocut.beat15s", defaultDurationMs: 15_000 },
  { id: "fast_punch", labelKey: "editor.autocut.fastPunch", defaultDurationMs: 15_000 },
  { id: "slow_cinematic", labelKey: "editor.autocut.slowCinematic", defaultDurationMs: 30_000 },
  { id: "original", labelKey: "editor.autocut.original", defaultDurationMs: 30_000 },
];

export function buildAutoCutPlan(
  presetId: AutoCutPresetId,
  sourceDurationMs: number,
  maxBudgetMs = AUTOCUT_MAX_BUDGET_MS
): AutoCutPlan {
  const safeDuration = Math.max(1_000, Math.min(sourceDurationMs || maxBudgetMs, maxBudgetMs));

  if (presetId === "original") {
    return {
      presetId,
      maxDurationMs: safeDuration,
      segments: [
        { id: "seg-0", startMs: 0, endMs: safeDuration, playbackRate: 1, transition: "cut" },
      ],
    };
  }

  const sliceMs = presetId === "fast_punch" ? 2_500 : presetId === "slow_cinematic" ? 5_000 : 3_750;
  const targetMs = presetId === "beat_15s" ? Math.min(safeDuration, 15_000) : safeDuration;
  const segments: AutoCutSegment[] = [];

  let cursor = 0;
  let index = 0;
  while (cursor < targetMs) {
    const endMs = Math.min(targetMs, cursor + sliceMs);
    segments.push({
      id: `seg-${index}`,
      startMs: cursor,
      endMs,
      playbackRate: presetId === "fast_punch" ? 1.15 : presetId === "slow_cinematic" ? 0.9 : 1,
      transition: presetId === "fast_punch" ? "punch_zoom" : "cut",
    });
    cursor = endMs;
    index += 1;
  }

  return { presetId, maxDurationMs: targetMs, segments };
}

/** The AutoCut segment that holds a source position, in milliseconds. */
export function autoCutSegmentAt(plan: AutoCutPlan, positionMs: number): AutoCutSegment | null {
  if (!plan.segments.length) return null;
  const clamped = Math.max(0, positionMs);
  return (
    plan.segments.find((segment) => clamped >= segment.startMs && clamped < segment.endMs) ??
    plan.segments[plan.segments.length - 1]
  );
}
