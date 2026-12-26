import type { EditorClip } from '@/src/types/create';
import { makeCurvePreviewClock } from './curvePreviewClock';
import { speedCurveBoundsMs } from './speedCurveExport';

// Editor clips are immutable snapshots, so cached schedules follow the same clip
// through seeks while edits create a new clip object and a new schedule.
const clocks = new WeakMap<EditorClip, Map<number, ReturnType<typeof makeCurvePreviewClock>>>();

export function clipCurveClock(clip: EditorClip, speed: number) {
  if (clip.speedCurve === undefined) return null;
  if (clip.type !== 'video' || !Array.isArray(clip.speedCurve)) throw new Error('Invalid speed curve.');
  let speeds = clocks.get(clip);
  if (!speeds) { speeds = new Map(); clocks.set(clip, speeds); }
  const previous = speeds.get(speed);
  if (previous) return previous;
  const bounds = speedCurveBoundsMs(clip.sourceDuration, clip.start, clip.end);
  const clock = makeCurvePreviewClock(clip.speedCurve, clip.sourceDuration, bounds.startMs, bounds.endMs,
    speed * (clip.initialSpeed ?? 1) * (clip.editSpeed ?? 1));
  // Avoid retaining an unbounded set of project speed settings for one clip.
  if (speeds.size >= 8) speeds.clear();
  speeds.set(speed, clock);
  return clock;
}
