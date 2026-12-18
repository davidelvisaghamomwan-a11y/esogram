import type { CropPreset } from './types';

/** Normalized coordinates keep edits independent of device and preview size. */
export type LayerKeyframe = {
  id: string;
  timeMs: number;
  x?: number;
  y?: number;
  scale?: number;
  rotation?: number;
  opacity?: number;
  easing?: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';
};

export type NormalizedTransform = {
  /** Optional animation track. Static layers remain fully backward compatible. */
  keyframes?: LayerKeyframe[];
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
};

export type TextLayer = NormalizedTransform & {
  id: string;
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  alignment: 'left' | 'center' | 'right';
  backgroundColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  shadowColor?: string;
};

export type StickerLayer = NormalizedTransform & {
  id: string;
  type: 'sticker';
  source: 'giphy' | 'emoji' | 'asset' | 'custom';
  uri: string;
  previewUri?: string;
  title?: string;
  isAnimated: boolean;
  width: number;
  height: number;
};

export type DrawingPoint = { x: number; y: number; pressure?: number };
export type DrawingStroke = {
  id: string;
  points: DrawingPoint[];
  color: string;
  width: number;
  opacity: number;
  tool: 'pen' | 'marker' | 'neon' | 'eraser';
};

export type DrawingLayer = NormalizedTransform & {
  id: string;
  type: 'drawing';
  strokes: DrawingStroke[];
};

export type PhotoLayer = TextLayer | StickerLayer | DrawingLayer;
export type PhotoLayerType = PhotoLayer['type'];

export type PhotoCanvasRecipe = {
  version: 1;
  crop: CropPreset;
  layers: PhotoLayer[];
};

export const createDefaultTransform = (): NormalizedTransform => ({
  x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1,
});

export const createPhotoCanvasRecipe = (): PhotoCanvasRecipe => ({
  version: 1,
  crop: 'original',
  layers: [],
});

export function addPhotoLayer<T extends PhotoLayer>(layers: PhotoLayer[], layer: T): PhotoLayer[] {
  return [...layers, layer];
}

export function updatePhotoLayer(
  layers: PhotoLayer[],
  id: string,
  patch: Partial<PhotoLayer>,
): PhotoLayer[] {
  return layers.map(layer => layer.id === id ? { ...layer, ...patch } as PhotoLayer : layer);
}

export function removePhotoLayer(layers: PhotoLayer[], id: string): PhotoLayer[] {
  return layers.filter(layer => layer.id !== id);
}

/** Append a stroke to the shared drawing layer, preserving paint/eraser order. */
export function appendDrawingStroke(
  layers: PhotoLayer[],
  stroke: DrawingStroke,
): { layers: PhotoLayer[]; layerId: string } {
  const existing = layers.find((layer): layer is DrawingLayer => layer.type === 'drawing');
  if (existing) {
    return {
      layers: updatePhotoLayer(layers, existing.id, { strokes: [...existing.strokes, stroke] }),
      layerId: existing.id,
    };
  }
  const layerId = `drawing-${stroke.id}`;
  const layer: DrawingLayer = {
    ...createDefaultTransform(),
    id: layerId,
    type: 'drawing',
    strokes: [stroke],
  };
  return { layers: addPhotoLayer(layers, layer), layerId };
}

export function reorderPhotoLayer(layers: PhotoLayer[], id: string, targetIndex: number): PhotoLayer[] {
  const from = layers.findIndex(layer => layer.id === id);
  if (from < 0) return layers;
  const next = [...layers];
  const [layer] = next.splice(from, 1);
  const index = Math.max(0, Math.min(next.length, Math.trunc(targetIndex)));
  next.splice(index, 0, layer);
  return next;
}

/** Convert a screen-space drag into normalized canvas coordinates. */
export function moveLayerBy(
  transform: NormalizedTransform,
  deltaX: number,
  deltaY: number,
  canvasWidth: number,
  canvasHeight: number,
): NormalizedTransform {
  if (canvasWidth <= 0 || canvasHeight <= 0) return transform;
  return {
    ...transform,
    x: clamp(transform.x + deltaX / canvasWidth, 0, 1),
    y: clamp(transform.y + deltaY / canvasHeight, 0, 1),
  };
}

/** Apply a pinch gesture while preventing zero-sized or runaway layers. */
export function scaleLayerBy(transform: NormalizedTransform, scaleFactor: number): NormalizedTransform {
  return { ...transform, scale: clamp(transform.scale * scaleFactor, 0.08, 12) };
}

export function rotateLayerBy(transform: NormalizedTransform, deltaDegrees: number): NormalizedTransform {
  return { ...transform, rotation: normalizeDegrees(transform.rotation + deltaDegrees) };
}

export function normalizeDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
