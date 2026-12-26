import type { SpeedCurvePoint } from './speedCurve';

export function defaultSpeedCurve(): SpeedCurvePoint[] {
  return [0, 0.25, 0.5, 0.75, 1].map((source) => ({ source, rate: 1 }));
}

/** Convert a graph touch to source seconds within the visible trim. */
export function curveSourceAtX(x: number, width: number, start: number, end: number): number | null {
  if (![x, width, start, end].every(Number.isFinite) || width <= 0 || start < 0 || end <= start) return null;
  return start + (end - start) * Math.max(0, Math.min(1, x / width));
}

/** Insert at the current source position without changing the curve's shape. */
export function addSpeedCurvePoint(points: readonly SpeedCurvePoint[], source: number): SpeedCurvePoint[] | null {
  if (!Number.isFinite(source) || source <= 0 || source >= 1 || points.some((point) => Math.abs(point.source - source) < 1e-5)) return null;
  const right = points.findIndex((point) => point.source > source);
  if (right <= 0) return null;
  const before = points[right - 1], after = points[right];
  const rate = before.rate + (after.rate - before.rate) * (source - before.source) / (after.source - before.source);
  return [...points.slice(0, right), { source, rate }, ...points.slice(right)];
}

/** The first and last points define the full source and cannot be removed. */
export function removeSpeedCurvePoint(points: readonly SpeedCurvePoint[], source: number): SpeedCurvePoint[] | null {
  const index = points.findIndex((point) => point.source === source);
  if (index <= 0 || index >= points.length - 1) return null;
  return [...points.slice(0, index), ...points.slice(index + 1)];
}

export function updateSpeedCurveRate(points: readonly SpeedCurvePoint[], source: number, rate: number): SpeedCurvePoint[] | null {
  if (!Number.isFinite(rate) || rate < 0.1 || rate > 10) return null;
  const index = points.findIndex((point) => point.source === source);
  if (index < 0) return null;
  return points.map((point, i) => i === index ? { ...point, rate } : point);
}

/** The visual graph has equal height above and below 1x on a logarithmic scale. */
export function curveRateAtY(y: number): number {
  return Math.round(Math.pow(10, 1 - 2 * Math.max(0, Math.min(1, y))) * 10) / 10;
}
export function curveYAtRate(rate: number): number {
  return (1 - Math.log10(Math.max(0.1, Math.min(10, rate)))) / 2;
}
