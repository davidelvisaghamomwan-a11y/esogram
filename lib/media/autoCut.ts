/**
 * AutoCut presets and deterministic cut plans for the video editor.
 *
 * A plan is non-destructive: it never trims or replaces the source file. The
 * preview loops through the active segment, and the publish pipeline receives
 * the plan with the post metadata.
 *
 * UI is TikTok-inspired: users browse generated "edits" (presets) as cards,
 * then apply one. Cuts remain client-side deterministic until a server AI
 * pipeline is wired.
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

export type AutoCutPresetMeta = {
  id: AutoCutPresetId;
  labelKey: string;
  /** Short TikTok-style card subtitle */
  blurb: string;
  defaultDurationMs: number;
  /** Accent for the result card */
  accent: string;
  /** Ionicons name used on the card */
  icon: "musical-notes" | "flash" | "film" | "infinite";
};

export const AUTOCUT_PRESETS: ReadonlyArray<AutoCutPresetMeta> = [
  {
    id: "beat_15s",
    labelKey: "editor.autocut.beat15s",
    blurb: "Tight 15s cuts locked to a beat feel",
    defaultDurationMs: 15_000,
    accent: "#FE2C55",
    icon: "musical-notes",
  },
  {
    id: "fast_punch",
    labelKey: "editor.autocut.fastPunch",
    blurb: "Snappy punch-zoom cuts · high energy",
    defaultDurationMs: 15_000,
    accent: "#25F4EE",
    icon: "flash",
  },
  {
    id: "slow_cinematic",
    labelKey: "editor.autocut.slowCinematic",
    blurb: "Longer holds · cinematic pacing",
    defaultDurationMs: 30_000,
    accent: "#A855F7",
    icon: "film",
  },
  {
    id: "original",
    labelKey: "editor.autocut.original",
    blurb: "Keep full clip · no automatic cuts",
    defaultDurationMs: 30_000,
    accent: "#FFFFFF",
    icon: "infinite",
  },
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
      transition: presetId === "fast_punch" ? "punch_zoom" : presetId === "slow_cinematic" ? "crossfade" : "cut",
    });
    cursor = endMs;
    index += 1;
  }

  return { presetId, maxDurationMs: targetMs, segments };
}

/** Apply a preset within the user's current source trim. */
export function buildAutoCutPlanForRange(presetId: AutoCutPresetId, startMs: number, endMs: number): AutoCutPlan | null {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
  const start = Math.max(0, Math.round(startMs));
  const duration = Math.round(endMs) - start;
  if (duration <= 0) return null;
  const plan = buildAutoCutPlan(presetId, duration);
  const segments = plan.segments.flatMap((segment) => {
    const end = Math.min(duration, segment.endMs);
    return end > segment.startMs ? [{ ...segment, startMs: start + segment.startMs, endMs: start + end }] : [];
  });
  return segments.length ? { ...plan, maxDurationMs: Math.min(duration, plan.maxDurationMs), segments } : null;
}

/** Build cuts inside a template's existing source range without changing its speed. */
export function buildTemplateAutoCutPlan(startMs: number, endMs: number, playbackRate: number): AutoCutPlan | null {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || !Number.isFinite(playbackRate) || playbackRate <= 0) return null;
  const start = Math.max(0, Math.round(startMs));
  const duration = Math.round(endMs) - start;
  if (duration <= 0) return null;
  const plan = buildAutoCutPlan('fast_punch', duration, duration);
  const segments = plan.segments.flatMap((segment) => {
    const end = Math.min(duration, segment.endMs);
    return end > segment.startMs ? [{ ...segment, startMs: start + segment.startMs, endMs: start + end, playbackRate }] : [];
  });
  return segments.length ? { ...plan, maxDurationMs: duration, segments } : null;
}

/** Preview the same 320ms punch-zoom window used by video export. */
export function autoCutPunchStrength(plan: AutoCutPlan | null, clipStartMs: number, outputMs: number): number {
  if (!plan || !Number.isFinite(outputMs)) return 0;
  return plan.segments.slice(0, -1).reduce((strongest, segment) => {
    if (segment.transition !== 'punch_zoom' || segment.playbackRate <= 0) return strongest;
    const boundary = (segment.endMs - clipStartMs) / segment.playbackRate;
    return Math.max(strongest, Math.max(0, 1 - Math.abs(outputMs - boundary) / 160));
  }, 0);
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

/** Human-readable duration for card badges (e.g. "0:15"). */
export function formatAutoCutDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
