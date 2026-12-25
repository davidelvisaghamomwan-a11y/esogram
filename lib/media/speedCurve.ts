/** A rate point at a fraction of the original source, before any trim or split. */
export type SpeedCurvePoint = { source: number; rate: number };

type Piece = { start: number; end: number; rate: number; slope: number; outputStart: number; duration: number };

/** A piecewise linear speed curve with source and output coordinates in seconds. */
export type SpeedCurveTiming = {
  duration: number;
  rateAt: (source: number) => number;
  outputAt: (source: number) => number;
  sourceAt: (output: number) => number;
};

function outputForDistance(distance: number, rate: number, slope: number): number {
  if (slope === 0) return distance / rate;
  return Math.log1p(distance * slope / rate) / slope;
}

function distanceForOutput(output: number, rate: number, slope: number): number {
  if (slope === 0) return output * rate;
  return rate * Math.expm1(output * slope) / slope;
}

/**
 * Integrate a positive speed function over a source range. Points are source
 * fractions so the same curve survives a trim or split without stretching it.
 * Callers must separately enforce their platform's playable/exportable rates.
 */
export function compileSpeedCurve(points: readonly SpeedCurvePoint[], sourceDuration: number, start: number, end: number, baseRate = 1): SpeedCurveTiming {
  if (!Number.isFinite(sourceDuration) || sourceDuration <= 0 || !Number.isFinite(start) || !Number.isFinite(end) ||
      start < 0 || end > sourceDuration || end <= start || !Number.isFinite(baseRate) || baseRate <= 0 ||
      points.length < 2 || points[0].source !== 0 || points[points.length - 1].source !== 1 ||
      points.some((point, index) => !Number.isFinite(point.source) || !Number.isFinite(point.rate) ||
        point.rate < 0.1 || point.rate > 10 || (index > 0 && point.source <= points[index - 1].source))) {
    throw new Error('Invalid speed curve.');
  }
  const pieces: Piece[] = [];
  let outputStart = 0;
  for (let index = 0; index < points.length - 1; index += 1) {
    const left = points[index], right = points[index + 1];
    const leftSource = left.source * sourceDuration, rightSource = right.source * sourceDuration;
    const from = Math.max(start, leftSource), to = Math.min(end, rightSource);
    if (to <= from) continue;
    const slope = (right.rate - left.rate) * baseRate / (rightSource - leftSource);
    const rate = left.rate * baseRate + (from - leftSource) * slope;
    const duration = outputForDistance(to - from, rate, slope);
    if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(duration) || duration <= 0) throw new Error('Invalid speed curve.');
    pieces.push({ start: from, end: to, rate, slope, outputStart, duration });
    outputStart += duration;
    if (!Number.isFinite(outputStart)) throw new Error('Invalid speed curve.');
  }
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  const requireFinite = (value: number) => {
    if (!Number.isFinite(value)) throw new Error('Invalid curve position.');
    return value;
  };
  return {
    duration: outputStart,
    rateAt: (source) => {
      const at = clamp(requireFinite(source), start, end);
      const piece = pieces.find((part) => at < part.end) ?? pieces[pieces.length - 1];
      return piece.rate + (at - piece.start) * piece.slope;
    },
    outputAt: (source) => {
      const at = clamp(requireFinite(source), start, end);
      const piece = pieces.find((part) => at < part.end) ?? pieces[pieces.length - 1];
      return piece.outputStart + outputForDistance(at - piece.start, piece.rate, piece.slope);
    },
    sourceAt: (output) => {
      const at = clamp(requireFinite(output), 0, outputStart);
      const piece = pieces.find((part) => at < part.outputStart + part.duration) ?? pieces[pieces.length - 1];
      return clamp(piece.start + distanceForOutput(at - piece.outputStart, piece.rate, piece.slope), piece.start, piece.end);
    },
  };
}
