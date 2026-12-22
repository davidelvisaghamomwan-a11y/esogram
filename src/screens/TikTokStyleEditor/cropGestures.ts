/**
 * Pure picture geometry for the crop page.
 *
 * The frame stays where the user put it. The picture is drawn cover-fit inside
 * the frame at scale 1 and is shifted by tx / ty from its contain rect centre.
 * Every helper keeps the picture covering the whole frame, so no gap can show.
 */
export type CropRect = { x: number; y: number; w: number; h: number };
export type CropPicture = { tx: number; ty: number; scale: number };

export const CROP_MIN_SCALE = 1;
export const CROP_MAX_SCALE = 6;
/** Small elastic overscroll while dragging; release springs back to cover. */
export const CROP_DRAG_BOUNCE = 28;

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Range of tx / ty that keeps the picture edge outside the frame edge. */
export function coverBounds(img: CropRect, frame: CropRect, scale: number, overscroll = 0) {
  const safeScale = Math.max(CROP_MIN_SCALE, scale);
  const cover = Math.max(frame.w / Math.max(1, img.w), frame.h / Math.max(1, img.h));
  const halfW = (img.w * cover * safeScale) / 2;
  const halfH = (img.h * cover * safeScale) / 2;
  const dxC = frame.x + frame.w / 2 - (img.x + img.w / 2);
  const dyC = frame.y + frame.h / 2 - (img.y + img.h / 2);
  const rangeX = Math.max(0, halfW - frame.w / 2) + Math.max(0, overscroll);
  const rangeY = Math.max(0, halfH - frame.h / 2) + Math.max(0, overscroll);
  return {
    minX: dxC - rangeX,
    maxX: dxC + rangeX,
    minY: dyC - rangeY,
    maxY: dyC + rangeY,
    centerX: dxC,
    centerY: dyC,
  };
}

/** Clamp a picture transform. `bounce` lets a drag go slightly past the edge. */
export function clampPicture(
  img: CropRect,
  frame: CropRect,
  next: CropPicture,
  bounce = 0
): CropPicture {
  const scale = clamp(next.scale, CROP_MIN_SCALE, CROP_MAX_SCALE);
  const bounds = coverBounds(img, frame, scale, bounce);
  return {
    scale,
    tx: clamp(next.tx, bounds.minX, bounds.maxX),
    ty: clamp(next.ty, bounds.minY, bounds.maxY),
  };
}

/** True when the picture is at fit: scale 1 and centred in the frame. */
export function isPictureFit(img: CropRect, frame: CropRect, picture: CropPicture): boolean {
  const bounds = coverBounds(img, frame, 1, 0);
  return (
    Math.abs(picture.scale - 1) < 0.02 &&
    Math.abs(picture.tx - bounds.centerX) < 0.75 &&
    Math.abs(picture.ty - bounds.centerY) < 0.75
  );
}

/** The picture at fit: whole frame covered, original centred. */
export function fitPicture(img: CropRect, frame: CropRect): CropPicture {
  const bounds = coverBounds(img, frame, 1, 0);
  return { scale: 1, tx: bounds.centerX, ty: bounds.centerY };
}

/** Double tap: fit -> 2x centred, any other state -> fit. */
export function togglePictureZoom(img: CropRect, frame: CropRect, picture: CropPicture): CropPicture {
  if (isPictureFit(img, frame, picture)) {
    const bounds = coverBounds(img, frame, 2, 0);
    return { scale: 2, tx: bounds.centerX, ty: bounds.centerY };
  }
  return fitPicture(img, frame);
}

/**
 * Pinch around the midpoint between the fingers. The same picture point stays
 * under the fingers, so the picture does not jump when the pinch starts.
 */
export function pinchPicture({
  img,
  frame,
  start,
  startMid,
  currentMid,
  startDistance,
  distance,
}: {
  img: CropRect;
  frame: CropRect;
  start: CropPicture;
  startMid: { x: number; y: number };
  currentMid: { x: number; y: number };
  startDistance: number;
  distance: number;
}): CropPicture {
  if (!(startDistance > 0) || !(distance > 0)) return clampPicture(img, frame, start, 0);
  const scale = clamp((start.scale * distance) / startDistance, CROP_MIN_SCALE, CROP_MAX_SCALE);
  const ratio = scale / Math.max(0.0001, start.scale);
  const imgCx = img.x + img.w / 2;
  const imgCy = img.y + img.h / 2;
  const startCx = imgCx + start.tx;
  const startCy = imgCy + start.ty;
  // Keep the source point that was under startMid under currentMid.
  const nextCx = currentMid.x - ratio * (startMid.x - startCx);
  const nextCy = currentMid.y - ratio * (startMid.y - startCy);
  return clampPicture(img, frame, { scale, tx: nextCx - imgCx, ty: nextCy - imgCy }, 0);
}

/** Drag one finger: move by the finger delta, with small elastic overscroll. */
export function dragPicture({
  img,
  frame,
  start,
  dx,
  dy,
}: {
  img: CropRect;
  frame: CropRect;
  start: CropPicture;
  dx: number;
  dy: number;
}): CropPicture {
  return clampPicture(img, frame, { scale: start.scale, tx: start.tx + dx, ty: start.ty + dy }, CROP_DRAG_BOUNCE);
}

/**
 * Convert the crop page picture state to the editor preview transform.
 * Both views show the picture cover-fit inside the frame, so the zoom is the
 * same number; the offset is the picture shift from the frame centre.
 */
export function pictureToEditorTransform(
  img: CropRect,
  frame: CropRect,
  picture: CropPicture
): { scale: number; x: number; y: number } {
  const dxC = frame.x + frame.w / 2 - (img.x + img.w / 2);
  const dyC = frame.y + frame.h / 2 - (img.y + img.h / 2);
  return {
    scale: clamp(picture.scale, CROP_MIN_SCALE, CROP_MAX_SCALE),
    x: frame.w > 0 ? (picture.tx - dxC) / frame.w : 0,
    y: frame.h > 0 ? (picture.ty - dyC) / frame.h : 0,
  };
}

/** Convert an editor preview transform back to the crop page picture state. */
export function editorTransformToPicture(
  img: CropRect,
  frame: CropRect,
  saved: { scale?: number; x?: number; y?: number }
): CropPicture {
  const scale = clamp(Number(saved.scale ?? 1) || 1, CROP_MIN_SCALE, CROP_MAX_SCALE);
  const dxC = frame.x + frame.w / 2 - (img.x + img.w / 2);
  const dyC = frame.y + frame.h / 2 - (img.y + img.h / 2);
  return clampPicture(img, frame, {
    scale,
    tx: dxC + (saved.x ?? 0) * frame.w,
    ty: dyC + (saved.y ?? 0) * frame.h,
  }, 0);
}
