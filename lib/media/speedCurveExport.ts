import { compileSpeedCurve, type SpeedCurvePoint } from './speedCurve';

/** Source-relative speed changes consumed by the Android timeline exporter. */
export type ExportSpeedChange = { offsetMs: number; speed: number };

/** Match export's millisecond trim while never rounding past the actual source. */
export function speedCurveBoundsMs(sourceDuration: number, start: number, end: number): { startMs: number; endMs: number } {
  if (![sourceDuration, start, end].every(Number.isFinite) || sourceDuration <= 0) throw new Error('Invalid speed curve export range.');
  const startMs = Math.round(Math.max(0, start) * 1000);
  const endMs = Math.min(Math.round(Math.min(sourceDuration, end) * 1000), Math.floor(sourceDuration * 1000));
  if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || endMs - startMs < 50) throw new Error('Invalid speed curve export range.');
  return { startMs, endMs };
}

/**
 * Sample a source-time curve into 50 ms steps. Each step uses its harmonic
 * average rate, preserving the curve's output time at every boundary.
 * This adapter stays behind the native capability gate until device tests pass.
 */
export function makeSpeedCurveExportSchedule(
  points: readonly SpeedCurvePoint[], sourceDuration: number, startMs: number, endMs: number, baseRate = 1,
): { changes: ExportSpeedChange[]; durationMs: number } {
  if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < 0 || endMs <= startMs ||
      Math.ceil((endMs - startMs) / 50) > 20000) throw new Error('Invalid speed curve export range.');
  const timing = compileSpeedCurve(points, sourceDuration, startMs / 1000, endMs / 1000, baseRate);
  // Linear interpolation reaches its extremes at endpoints and control points.
  const samplePositions = [startMs / 1000, endMs / 1000, ...points.map((p) => p.source * sourceDuration)
    .filter((position) => position > startMs / 1000 && position < endMs / 1000)];
  if (samplePositions.some((position) => timing.rateAt(position) < 0.25 || timing.rateAt(position) > 4)) {
    throw new Error('This speed curve is outside the supported export range.');
  }
  const changes: ExportSpeedChange[] = [];
  for (let position = startMs; position < endMs; position += 50) {
    const next = Math.min(endMs, position + 50);
    const outputSeconds = timing.outputAt(next / 1000) - timing.outputAt(position / 1000);
    const average = ((next - position) / 1000) / outputSeconds;
    if (!Number.isFinite(average) || average < 0.25 - 1e-9 || average > 4 + 1e-9) throw new Error('Invalid speed curve export rate.');
    changes.push({ offsetMs: position - startMs, speed: Math.max(0.25, Math.min(4, average)) });
  }
  return { changes, durationMs: timing.duration * 1000 };
}
