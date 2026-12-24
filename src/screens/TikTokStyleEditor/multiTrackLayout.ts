/** Default timeline spacing; a second moves 30% farther than the original 40px. */
export const DEFAULT_TIMELINE_PIXELS_PER_SECOND = 52;

/** Timeline scroll coordinates are output time, not source-media time. */
export function timeAtOffset(offset: number, pixelsPerSecond: number, duration: number): number {
  if (!Number.isFinite(offset) || !Number.isFinite(pixelsPerSecond) || pixelsPerSecond <= 0 || !Number.isFinite(duration)) return 0;
  return Math.max(0, Math.min(Math.max(0, duration), offset / pixelsPerSecond));
}

export function previewSize(width: number, height: number, top: number, bottom: number, expanded: boolean, extraLaneHeight = 0) {
  const controls = height < 450 ? 278 : 310;
  const available = Math.max(0, Math.min(height * (expanded ? 0.57 : 0.44), height - top - Math.max(bottom, 12) - controls - extraLaneHeight));
  const previewHeight = Math.max(0, Math.min(available, Math.max(0, width - 24) * 16 / 9));
  return { width: Math.min(Math.max(0, width - 24), previewHeight * 9 / 16), height: previewHeight };
}
