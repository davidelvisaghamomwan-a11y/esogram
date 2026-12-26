import type { SpeedCurvePoint } from './speedCurve';
import { makeSpeedCurveExportSchedule } from './speedCurveExport';

export type CurvePreviewSnapshot = { sourceMs: number; outputMs: number; rate: number };

/** Use the same source-relative steps as the native export plan. */
export function makeCurvePreviewClock(points: readonly SpeedCurvePoint[], sourceDuration: number, startMs: number, endMs: number, baseRate = 1) {
  const { changes } = makeSpeedCurveExportSchedule(points, sourceDuration, startMs, endMs, baseRate);
  const outputStarts: number[] = [];
  let durationMs = 0;
  changes.forEach((change, index) => {
    outputStarts.push(durationMs);
    durationMs += ((changes[index + 1]?.offsetMs ?? endMs - startMs) - change.offsetMs) / change.speed;
  });
  const floorIndex = (values: readonly number[], value: number) => {
    let left = 0, right = values.length - 1;
    while (left < right) {
      const middle = Math.ceil((left + right) / 2);
      if (values[middle] <= value) left = middle; else right = middle - 1;
    }
    return left;
  };
  const offsets = changes.map((change) => change.offsetMs);
  const finite = (value: number) => {
    if (!Number.isFinite(value)) throw new Error('Invalid curve preview position.');
    return value;
  };
  return {
    durationMs,
    atSource(sourceMs: number): CurvePreviewSnapshot {
      const source = Math.max(startMs, Math.min(endMs, finite(sourceMs)));
      const offset = source - startMs;
      const index = floorIndex(offsets, offset);
      return { sourceMs: source, outputMs: outputStarts[index] + (offset - offsets[index]) / changes[index].speed, rate: changes[index].speed };
    },
    sourceAtOutput(outputMs: number): number {
      const output = Math.max(0, Math.min(durationMs, finite(outputMs)));
      const index = floorIndex(outputStarts, output);
      return Math.min(endMs, startMs + offsets[index] + (output - outputStarts[index]) * changes[index].speed);
    },
  };
}

/** Serialize native rate changes and retain only the latest requested rate. */
export function createCurveRateController(applyRate: (rate: number) => Promise<unknown>, onError: (error: unknown) => void) {
  let pending: number | null = null;
  let applied: number | null = null;
  let busy = false;
  let failed = false;
  let disposed = false;
  let playerVersion = 0;
  const flush = () => {
    if (disposed || busy || failed || pending === null || pending === applied) return;
    const rate = pending;
    const version = playerVersion;
    busy = true;
    void Promise.resolve().then(() => disposed || version !== playerVersion ? undefined : applyRate(rate)).then(() => {
      if (!disposed && version === playerVersion) applied = rate;
    }, (error: unknown) => {
      if (!disposed && version === playerVersion) { failed = true; onError(error); }
    }).finally(() => { busy = false; flush(); });
  };
  return {
    request(rate: number) {
      if (disposed || failed || !Number.isFinite(rate) || rate < 0.25 || rate > 4) return false;
      pending = rate;
      flush();
      return true;
    },
    /** Call when the video instance changes, then request its current rate. */
    replacePlayer() {
      if (disposed) return false;
      playerVersion += 1;
      pending = null;
      applied = null;
      failed = false;
      return true;
    },
    dispose() { disposed = true; pending = null; },
  };
}

/** Poll Expo AV while playing on web, where timeupdate events can be sparse. */
export function startCurveStatusPolling(readStatus: () => Promise<unknown>, onError: (error: unknown) => void, intervalMs = 40) {
  if (!Number.isFinite(intervalMs) || intervalMs < 10) throw new Error('Invalid curve preview interval.');
  let stopped = false;
  let busy = false;
  const stop = () => { stopped = true; clearInterval(timer); };
  const timer = setInterval(() => {
    if (stopped || busy) return;
    busy = true;
    void Promise.resolve().then(() => stopped ? undefined : readStatus()).catch((error: unknown) => {
      if (!stopped) { stop(); onError(error); }
    }).finally(() => { busy = false; });
  }, intervalMs);
  return stop;
}
