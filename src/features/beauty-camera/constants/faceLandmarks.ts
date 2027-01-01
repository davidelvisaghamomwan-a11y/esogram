/**
 * MediaPipe Face Landmarker (478-point mesh) landmark index sets
 * and front-camera coordinate mapping helpers.
 */

export interface NormalizedLandmark {
  x: number;
  y: number;
  z?: number;
}

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Outer contour of the face oval (36 points, ordered clockwise).
 */
export const FACE_OVAL_INDICES: readonly number[] = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378,
  400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21,
  54, 103, 67, 109,
];

/**
 * Outer contour of the lips (upper + lower, ordered loop).
 */
export const OUTER_LIPS_INDICES: readonly number[] = [
  61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37,
  39, 40, 185,
];

/**
 * Inner contour of the lips (used as the mouth cutout hole).
 */
export const INNER_LIPS_INDICES: readonly number[] = [
  78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82,
  81, 80, 191,
];

/**
 * Left eye contour (excluded from skin smoothing to keep eyes sharp).
 */
export const LEFT_EYE_INDICES: readonly number[] = [
  33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246,
];

/**
 * Right eye contour (excluded from skin smoothing to keep eyes sharp).
 */
export const RIGHT_EYE_INDICES: readonly number[] = [
  263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388,
  466,
];

/**
 * Left eyebrow contour (excluded from skin smoothing to keep brows sharp).
 */
export const LEFT_EYEBROW_INDICES: readonly number[] = [
  70, 63, 105, 66, 107, 55, 65, 52, 53, 46,
];

/**
 * Right eyebrow contour (excluded from skin smoothing to keep brows sharp).
 */
export const RIGHT_EYEBROW_INDICES: readonly number[] = [
  300, 293, 334, 296, 336, 285, 295, 282, 283, 276,
];

/**
 * Approximate cheek center/region indices for blush placement.
 */
export const LEFT_CHEEK_INDICES: readonly number[] = [
  116, 123, 147, 213, 192, 187, 207, 205, 50, 117, 118, 101,
];

export const RIGHT_CHEEK_INDICES: readonly number[] = [
  345, 352, 376, 433, 416, 411, 427, 425, 280, 346, 347, 330,
];

export interface TransformOptions {
  /** Frame / canvas width in pixels. */
  width: number;
  /** Frame / canvas height in pixels. */
  height: number;
  /**
   * Mirror horizontally. Leave false when landmarks and the rendered canvas
   * come from the same camera frame (VisionCamera already mirrors iOS front
   * frames, while Android frame-processor buffers are not mirrored).
   */
  mirror?: boolean;
  /** Optional sensor orientation compensation in degrees (0 | 90 | 180 | 270). */
  rotationDegrees?: 0 | 90 | 180 | 270;
}

/**
 * Converts a normalized MediaPipe landmark [0..1] into frame/canvas pixel coordinates,
 * applying optional rotation and front-camera horizontal mirroring.
 */
export function mapLandmarkToFrame(
  landmark: NormalizedLandmark,
  options: TransformOptions,
): Point2D {
  "worklet";
  const { width, height, mirror = false, rotationDegrees = 0 } = options;

  let nx = landmark.x;
  let ny = landmark.y;

  if (rotationDegrees === 90) {
    const tx = nx;
    nx = 1 - ny;
    ny = tx;
  } else if (rotationDegrees === 180) {
    nx = 1 - nx;
    ny = 1 - ny;
  } else if (rotationDegrees === 270) {
    const tx = nx;
    nx = ny;
    ny = 1 - tx;
  }

  if (mirror) {
    nx = 1 - nx;
  }

  return {
    x: nx * width,
    y: ny * height,
  };
}

/**
 * Maps an array of landmark indices to pixel-space polygon vertices.
 */
export function getPolygonPoints(
  landmarks: readonly NormalizedLandmark[],
  indices: readonly number[],
  options: TransformOptions,
): Point2D[] {
  "worklet";
  const points: Point2D[] = [];
  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    if (idx < landmarks.length) {
      points.push(mapLandmarkToFrame(landmarks[idx], options));
    }
  }
  return points;
}

/**
 * Computes the centroid and approximate radius of a landmark region in pixel space.
 */
export function getRegionBounds(
  landmarks: readonly NormalizedLandmark[],
  indices: readonly number[],
  options: TransformOptions,
): { center: Point2D; radiusX: number; radiusY: number } | null {
  "worklet";
  const pts = getPolygonPoints(landmarks, indices, options);
  if (pts.length === 0) return null;

  let sumX = 0;
  let sumY = 0;
  let minX = pts[0].x;
  let maxX = pts[0].x;
  let minY = pts[0].y;
  let maxY = pts[0].y;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    sumX += p.x;
    sumY += p.y;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  return {
    center: { x: sumX / pts.length, y: sumY / pts.length },
    radiusX: Math.max(8, (maxX - minX) * 0.65),
    radiusY: Math.max(8, (maxY - minY) * 0.65),
  };
}
