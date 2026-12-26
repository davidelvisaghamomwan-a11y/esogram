import type { EditorClip } from '@/src/types/create';
import { makeCurvePreviewClock } from './curvePreviewClock';
import { resolvePlaybackSpeed } from './playbackSpeed';
import type { SpeedCurvePoint } from './speedCurve';
import { speedCurveBoundsMs } from './speedCurveExport';

export type CurveTimelinePosition = { clipIndex: number; sourceSeconds: number; timelineSeconds: number; rate: number };

/** Build output/source mappings from the same curve schedule used for export. */
export function createCurveTimeline(clips: readonly EditorClip[], speed: number, curves: Record<string, readonly SpeedCurvePoint[]> = {}) {
  if (!clips.length || !Number.isFinite(speed) || speed < 0.25 || speed > 4) throw new Error('Invalid curve timeline.');
  for (const id of Object.keys(curves)) {
    if (clips.filter((clip) => clip.id === id).length !== 1) throw new Error('A speed curve clip is missing or duplicated.');
  }
  let total = 0;
  const entries = clips.map((clip) => {
    if (![clip.start, clip.end, clip.sourceDuration].every(Number.isFinite) || clip.sourceDuration <= 0 ||
        clip.start < 0 || clip.end <= clip.start || clip.end > clip.sourceDuration) throw new Error('Invalid curve timeline clip.');
    const hasCurve = Object.prototype.hasOwnProperty.call(curves, clip.id);
    const points = hasCurve ? curves[clip.id] : undefined;
    if (hasCurve && (!Array.isArray(points) || clip.type !== 'video')) throw new Error('Invalid speed curve.');
    const base = resolvePlaybackSpeed(speed, clip.type === 'video' ? clip.initialSpeed : undefined,
      clip.type === 'video' ? clip.editSpeed : undefined);
    const bounds = points ? speedCurveBoundsMs(clip.sourceDuration, clip.start, clip.end) : null;
    const clock = points && bounds ? makeCurvePreviewClock(points, clip.sourceDuration, bounds.startMs, bounds.endMs,
      speed * (clip.initialSpeed ?? 1) * (clip.editSpeed ?? 1)) : null;
    const startSeconds = bounds ? bounds.startMs / 1000 : clip.start;
    const endSeconds = bounds ? bounds.endMs / 1000 : clip.end;
    const duration = clock ? clock.durationMs / 1000 : (endSeconds - startSeconds) / base;
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(total + duration)) throw new Error('Invalid curve timeline clip.');
    const entry = { clip, clock, base, startSeconds, endSeconds, duration, timelineStart: total };
    total += duration;
    return entry;
  });
  const finite = (value: number) => {
    if (!Number.isFinite(value)) throw new Error('Invalid curve timeline position.');
    return value;
  };
  return {
    duration: total,
    atTimeline(seconds: number): CurveTimelinePosition {
      const time = Math.max(0, Math.min(total, finite(seconds)));
      const found = entries.findIndex((entry, index) => time < entry.timelineStart + entry.duration || index === entries.length - 1);
      const entry = entries[found];
      const local = time - entry.timelineStart;
      const sourceSeconds = entry.clock ? entry.clock.sourceAtOutput(local * 1000) / 1000 :
        Math.min(entry.endSeconds, entry.startSeconds + local * entry.base);
      const rate = entry.clock ? entry.clock.atSource(sourceSeconds * 1000).rate : entry.base;
      return { clipIndex: found, sourceSeconds, timelineSeconds: time, rate };
    },
    atSource(clipIndex: number, sourceSeconds: number): CurveTimelinePosition {
      if (!Number.isInteger(clipIndex) || clipIndex < 0 || clipIndex >= entries.length) throw new Error('Invalid curve timeline clip.');
      const entry = entries[clipIndex];
      const source = Math.max(entry.startSeconds, Math.min(entry.endSeconds, finite(sourceSeconds)));
      const snapshot = entry.clock?.atSource(source * 1000);
      const local = snapshot ? snapshot.outputMs / 1000 : (source - entry.startSeconds) / entry.base;
      return { clipIndex, sourceSeconds: source, timelineSeconds: entry.timelineStart + local, rate: snapshot?.rate ?? entry.base };
    },
  };
}
