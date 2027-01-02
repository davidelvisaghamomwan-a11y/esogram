/** Timeline scroll coordinates are output time, not source-media time. */
export function timeAtOffset(offset: number, pixelsPerSecond: number, duration: number): number {
  if (!Number.isFinite(offset) || !Number.isFinite(pixelsPerSecond) || pixelsPerSecond <= 0 || !Number.isFinite(duration)) return 0;
  return Math.max(0, Math.min(Math.max(0, duration), offset / pixelsPerSecond));
}

/** Map a horizontal filmstrip drag to the timeline time passing under a fixed playhead. */
export function timelineScrubTime(originTime: number, translationX: number, pixelsPerSecond: number, duration: number): number {
  if (![originTime, translationX, pixelsPerSecond, duration].every(Number.isFinite) || pixelsPerSecond <= 0) return 0;
  return Math.max(0, Math.min(Math.max(0, duration), originTime - translationX / pixelsPerSecond));
}

/** Seconds that fill the timeline viewport by default for a video of this length. */
export function timelineDefaultSeconds(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 6;
  // Short clips keep a TikTok studio scale: about 6s across the viewport, so 1s ruler labels fit
  // and a clip longer than the window scrolls under the centre playhead.
  if (duration <= 6) return Math.max(duration, 1);
  if (duration <= 30) return 6;
  if (duration <= 120) return 30;
  return 45;
}

/** Default zoom: clips up to 6s fit, longer short clips show 6s, 30s-2min shows 30s, longer shows 45s. */
export function timelineDefaultPixelsPerSecond(duration: number, viewportWidth: number): number {
  const viewport = Math.max(1, viewportWidth);
  return viewport / timelineDefaultSeconds(duration);
}

/** Fully zoomed out: the whole video fits the viewport, for any length. */
export function timelineMinPixelsPerSecond(duration: number, viewportWidth: number): number {
  const viewport = Math.max(1, viewportWidth);
  return Math.max(0.02, viewport / Math.max(duration, 0.25));
}

/** Fully zoomed in: one second fills the viewport, for frame-level trim and split. */
export function timelineMaxPixelsPerSecond(viewportWidth: number): number {
  return Math.max(1, viewportWidth);
}

export function clampTimelinePixelsPerSecond(value: number, duration: number, viewportWidth: number): number {
  const min = timelineMinPixelsPerSecond(duration, viewportWidth);
  const max = Math.max(min, timelineMaxPixelsPerSecond(viewportWidth));
  return Math.max(min, Math.min(max, value));
}

const RULER_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
/** Smallest gap between ruler labels in dp, so labels never overlap. */
const MIN_LABEL_GAP = 48;
const MIN_MINOR_GAP = 5;

/** Ruler label and small-tick spacing in seconds for the current zoom. */
const MINOR_BY_MAJOR: Record<number, number> = {
  1: 0.5, 2: 1, 5: 1, 10: 2, 15: 5, 30: 5, 60: 10, 120: 30, 300: 60, 600: 120, 900: 180, 1800: 300, 3600: 600,
};

export function timelineRulerSteps(pixelsPerSecond: number): { major: number; minor: number } {
  const pps = Math.max(0.01, pixelsPerSecond);
  const major = RULER_STEPS.find((step) => step * pps >= MIN_LABEL_GAP) ?? RULER_STEPS[RULER_STEPS.length - 1];
  const preferred = MINOR_BY_MAJOR[major] ?? major / 5;
  const minor = preferred * pps >= MIN_MINOR_GAP ? preferred : major / 2;
  return { major, minor };
}

/** One frame at 30 fps; Effect House “step back/forward” maps to a small fixed seek. */
export const TIMELINE_TRANSPORT_STEP_SECONDS = 1 / 30;

export type TimelineTransportAction = 'start' | 'end' | 'stepBack' | 'stepForward';

/** Seek targets for timeline transport buttons (jump and single-step). */
/** Minimum width reserved for the current-time label in the transport row. */
export const TRANSPORT_TIME_LABEL_WIDTH = 76;
/** Match `TOUCH_TARGET` in `lib/layout.ts` for layout math in tests. */
export const TRANSPORT_TOUCH_TARGET = 48;

/** Inline row fits time, five nav buttons, and undo/redo/expand at full touch size. */
export function transportFitsInline(contentWidth: number): boolean {
  if (!Number.isFinite(contentWidth) || contentWidth <= 0) return false;
  const historyWidth = TRANSPORT_TOUCH_TARGET * 3 + 12;
  const navWidth = TRANSPORT_TOUCH_TARGET * 5;
  return contentWidth >= TRANSPORT_TIME_LABEL_WIDTH + navWidth + historyWidth;
}

/** Nav button edge length when every control must share one row without overlap. */
export function transportInlineNavSize(contentWidth: number): number {
  const spare = contentWidth - TRANSPORT_TIME_LABEL_WIDTH - (TRANSPORT_TOUCH_TARGET * 3 + 12);
  return Math.min(TRANSPORT_TOUCH_TARGET, Math.max(36, Math.floor(spare / 5)));
}

export function timelineTransportSeek(
  playhead: number,
  total: number,
  action: TimelineTransportAction,
  stepSeconds = TIMELINE_TRANSPORT_STEP_SECONDS,
): number {
  const duration = Number.isFinite(total) && total > 0 ? total : 0;
  const at = Number.isFinite(playhead) ? playhead : 0;
  const step = Number.isFinite(stepSeconds) && stepSeconds > 0 ? stepSeconds : TIMELINE_TRANSPORT_STEP_SECONDS;
  switch (action) {
    case 'start': return 0;
    case 'end': return duration;
    case 'stepBack': return Math.max(0, at - step);
    case 'stepForward': return Math.min(duration, at + step);
  }
}

export function previewSize(width: number, height: number, top: number, bottom: number, expanded: boolean, extraLaneHeight = 0) {
  // Stacked transport (time/history + nav) is taller than the old single 52px bar.
  const controls = height < 450 ? 326 : 358;
  const available = Math.max(0, Math.min(height * (expanded ? 0.57 : 0.44), height - top - Math.max(bottom, 12) - controls - extraLaneHeight));
  const previewHeight = Math.max(0, Math.min(available, Math.max(0, width - 24) * 16 / 9));
  return { width: Math.min(Math.max(0, width - 24), previewHeight * 9 / 16), height: previewHeight };
}
