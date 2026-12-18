import { BlendMode, FontStyle, ImageFormat, PaintStyle, Skia, StrokeCap, StrokeJoin, type SkCanvas } from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import type { EsogramMediaAsset, MediaEditRecipe } from './types';
import type { DrawingLayer, PhotoLayer, StickerLayer, TextLayer } from './layers';

export type PhotoRenderResult = {
  uri: string;
  width: number;
  height: number;
  mimeType: 'image/jpeg';
  renderer: 'skia';
};

type Matrix = number[];
type SkiaData = Awaited<ReturnType<typeof Skia.Data.fromURI>>;

/** Decode both local media-picker URIs and remote GIPHY URLs into Skia data. */
async function loadSkiaDataUncached(uri: string) {
  if (uri.startsWith('https://') || uri.startsWith('http://')) {
    const response = await fetch(uri);
    if (!response.ok) throw new Error(`Could not download media layer (${response.status}).`);
    return Skia.Data.fromBytes(new Uint8Array(await response.arrayBuffer()));
  }
  return Skia.Data.fromURI(uri);
}

const skiaDataCache = new Map<string, Promise<SkiaData>>();
async function loadSkiaData(uri: string) {
  let pending = skiaDataCache.get(uri);
  if (!pending) {
    pending = loadSkiaDataUncached(uri);
    skiaDataCache.set(uri, pending);
  }
  return pending;
}

/** Build a Skia 4x5 color matrix from the active look and manual adjustments. */
export function createPhotoColorMatrix(recipe: MediaEditRecipe): Matrix {
  const identity: Matrix = [1,0,0,0,0, 0,1,0,0,0, 0,0,1,0,0, 0,0,0,1,0];
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  const intensity = clamp(recipe.filterIntensity / 100, 0, 1);
  const filters: Record<string, Matrix> = {
    original: identity,
    vivid: [1.16,-0.04,-0.02,0,0, -0.02,1.16,-0.04,0,0, -0.04,-0.02,1.16,0,0, 0,0,0,1,0],
    warm: [1.08,0.02,0,0,0.015, 0,1.02,0,0,0.005, 0,0,0.91,0,0, 0,0,0,1,0],
    cool: [0.93,0,0,0,0, 0,1.01,0,0,0, 0,0,1.1,0,0.015, 0,0,0,1,0],
    cinema: [1.08,0,0,0,0.015, 0,0.98,0,0,0.005, 0,0,0.88,0,0.01, 0,0,0,1,0],
    mono: [0.2126,0.7152,0.0722,0,0, 0.2126,0.7152,0.0722,0,0, 0.2126,0.7152,0.0722,0,0, 0,0,0,1,0],
  };
  const blend = (a: Matrix, b: Matrix, t: number) => a.map((v, i) => v + (b[i] - v) * t);
  const multiply = (a: Matrix, b: Matrix): Matrix => {
    const out = new Array<number>(20).fill(0);
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        for (let k = 0; k < 4; k += 1) out[row*5+col] += a[row*5+k] * b[k*5+col];
      }
      out[row*5+4] = a[row*5+4];
      for (let k = 0; k < 4; k += 1) out[row*5+4] += a[row*5+k] * b[k*5+4];
    }
    return out;
  };
  const filter = blend(identity, filters[recipe.filter] ?? identity, intensity);
  const sat = clamp(1 + recipe.saturation / 100, 0, 2.5);
  const r = 0.2126 * (1 - sat), g = 0.7152 * (1 - sat), b = 0.0722 * (1 - sat);
  const saturation: Matrix = [r+sat,g,b,0,0, r,g+sat,b,0,0, r,g,b+sat,0,0, 0,0,0,1,0];
  const contrast = clamp(1 + recipe.contrast / 100, 0, 3);
  const brightness = clamp(recipe.brightness / 100, -1, 1);
  const offset = 0.5 * (1 - contrast) + brightness;
  const adjustment: Matrix = [contrast,0,0,0,offset, 0,contrast,0,0,offset, 0,0,contrast,0,offset, 0,0,0,1,0];
  return multiply(adjustment, multiply(saturation, filter));
}

function makePaint(color: string, opacity: number, antiAlias = true) {
  const paint = Skia.Paint();
  paint.setAntiAlias(antiAlias);
  paint.setColor(Skia.Color(color));
  paint.setAlphaf(Math.max(0, Math.min(1, opacity)));
  return paint;
}

function drawTextLayer(canvas: SkCanvas, layer: TextLayer, width: number, height: number) {
  const fontSize = Math.max(8, layer.fontSize * width / 1080);
  const fontManager = Skia.FontMgr.System();
  const family = layer.fontFamily === 'System' ? 'sans-serif' : layer.fontFamily;
  const typeface = fontManager.matchFamilyStyle(family, FontStyle.Normal);
  const font = Skia.Font(typeface, fontSize);
  const textWidth = font.measureText(layer.text).width;
  const x = layer.alignment === 'center' ? -textWidth / 2 : layer.alignment === 'right' ? -textWidth : 0;
  const y = Math.max(8, fontSize * 0.35);
  if (layer.backgroundColor) {
    const background = makePaint(layer.backgroundColor, layer.opacity);
    canvas.drawRect(Skia.XYWHRect(x - fontSize * 0.24, y - fontSize, textWidth + fontSize * 0.48, fontSize * 1.35), background);
  }
  const paint = makePaint(layer.color, layer.opacity);
  if (layer.shadowColor) {
    const shadow = makePaint(layer.shadowColor, layer.opacity);
    canvas.drawText(layer.text, x + 1, y + 2, shadow, font);
  }
  if (layer.strokeColor && (layer.strokeWidth ?? 0) > 0) {
    const stroke = makePaint(layer.strokeColor, layer.opacity);
    stroke.setStyle(PaintStyle.Stroke);
    stroke.setStrokeWidth(layer.strokeWidth ?? 1);
    canvas.drawText(layer.text, x, y, stroke, font);
  }
  canvas.drawText(layer.text, x, y, paint, font);
}

async function drawStickerLayer(
  canvas: SkCanvas,
  layer: StickerLayer,
  width: number,
  height: number,
) {
  const data = await loadSkiaData(layer.uri);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) return;
  const targetWidth = layer.width * layer.scale * width / 1080;
  const targetHeight = layer.height * layer.scale * height / 1080;
  const x = layer.x * width - targetWidth / 2;
  const y = layer.y * height - targetHeight / 2;
  const paint = makePaint('#FFFFFF', layer.opacity);
  canvas.save();
  canvas.translate(layer.x * width, layer.y * height);
  canvas.rotate(layer.rotation, 0, 0);
  canvas.drawImageRect(
    image,
    Skia.XYWHRect(0, 0, image.width(), image.height()),
    Skia.XYWHRect(-targetWidth / 2, -targetHeight / 2, targetWidth, targetHeight),
    paint,
  );
  canvas.restore();
  void x; void y;
}

function drawDrawingLayer(
  canvas: SkCanvas,
  layer: DrawingLayer,
  width: number,
  height: number,
) {
  canvas.save();
  canvas.translate(layer.x * width, layer.y * height);
  canvas.rotate(layer.rotation, 0, 0);
  canvas.scale(layer.scale, layer.scale);
  for (const stroke of layer.strokes) {
    if (!stroke.points.length) continue;
    const path = Skia.Path.Make();
    path.moveTo((stroke.points[0].x - 0.5) * width, (stroke.points[0].y - 0.5) * height);
    for (let i = 1; i < stroke.points.length; i += 1) {
      const point = stroke.points[i];
      path.lineTo((point.x - 0.5) * width, (point.y - 0.5) * height);
    }
    const baseWidth = Math.max(1, stroke.width * Math.max(width, height) / 1080);
    const opacity = Math.max(0, Math.min(1, stroke.opacity * layer.opacity));
    const paint = makePaint(stroke.color, opacity);
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeCap(StrokeCap.Round);
    paint.setStrokeJoin(StrokeJoin.Round);

    // Keep brush semantics in the saved recipe instead of silently flattening
    // every stroke into an identical pen line.
    if (stroke.tool === 'eraser') {
      paint.setBlendMode(BlendMode.Clear);
      paint.setStrokeWidth(baseWidth * 2.5);
      canvas.drawPath(path, paint);
      continue;
    }
    if (stroke.tool === 'marker') {
      paint.setAlphaf(opacity * 0.48);
      paint.setStrokeWidth(baseWidth * 2.1);
      canvas.drawPath(path, paint);
      continue;
    }
    if (stroke.tool === 'neon') {
      const glow = makePaint(stroke.color, opacity * 0.22);
      glow.setStyle(PaintStyle.Stroke);
      glow.setStrokeWidth(baseWidth * 3.2);
      glow.setStrokeCap(StrokeCap.Round);
      glow.setStrokeJoin(StrokeJoin.Round);
      canvas.drawPath(path, glow);
      paint.setColor(Skia.Color('#FFFFFF'));
      paint.setAlphaf(opacity * 0.92);
      paint.setStrokeWidth(Math.max(1, baseWidth * 0.52));
      canvas.drawPath(path, paint);
      continue;
    }
    paint.setStrokeWidth(baseWidth);
    canvas.drawPath(path, paint);
  }
  canvas.restore();
}

/** Render geometry, color grading, text, sticker and drawing layers into one JPEG. */
export async function renderPhoto(
  asset: EsogramMediaAsset,
  recipe: MediaEditRecipe,
  quality = 96,
): Promise<PhotoRenderResult> {
  if (asset.kind !== 'photo') throw new Error('Photo renderer only accepts photo assets.');
  if (!asset.uri) throw new Error('The selected photo has no readable local URI.');

  const sourceData = await loadSkiaData(asset.uri);
  const sourceImage = Skia.Image.MakeImageFromEncoded(sourceData);
  if (!sourceImage) throw new Error('Skia could not decode the selected photo.');
  const width = Math.max(1, Math.round(asset.width ?? sourceImage.width()));
  const height = Math.max(1, Math.round(asset.height ?? sourceImage.height()));
  const rotated = recipe.rotation === 90 || recipe.rotation === 270;
  const outputWidth = rotated ? height : width;
  const outputHeight = rotated ? width : height;
  const ratio = recipe.cropPreset === 'square' ? 1
    : recipe.cropPreset === 'portrait' ? 4/5
    : recipe.cropPreset === 'story' ? 9/16
    : outputWidth/outputHeight;
  let cropWidth = outputWidth, cropHeight = outputHeight;
  if (outputWidth/outputHeight > ratio) cropWidth = Math.max(1, Math.round(outputHeight*ratio));
  else cropHeight = Math.max(1, Math.round(outputWidth/ratio));

  const actions: Array<{rotate:number}|{crop:{originX:number;originY:number;width:number;height:number}}> = [];
  if (recipe.rotation !== 0) actions.push({rotate:recipe.rotation});
  if (recipe.cropPreset !== 'original') actions.push({crop:{
    originX:Math.max(0,Math.floor((outputWidth-cropWidth)/2)),
    originY:Math.max(0,Math.floor((outputHeight-cropHeight)/2)),
    width:cropWidth,height:cropHeight,
  }});
  const geometry = await ImageManipulator.manipulateAsync(asset.uri, actions, {
    compress: 1, format: ImageManipulator.SaveFormat.PNG,
  });
  const data = await loadSkiaData(geometry.uri);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) throw new Error('Skia could not decode the selected photo.');

  const renderWidth = image.width(), renderHeight = image.height();
  const surface = Skia.Surface.MakeOffscreen(renderWidth, renderHeight);
  if (!surface) throw new Error('Skia could not allocate a photo rendering surface.');
  const canvas = surface.getCanvas();
  canvas.clear(Skia.Color('transparent'));
  const basePaint = Skia.Paint();
  basePaint.setAntiAlias(true);
  basePaint.setColorFilter(Skia.ColorFilter.MakeMatrix(createPhotoColorMatrix(recipe)));
  canvas.drawImage(image, 0, 0, basePaint);

  for (const layer of recipe.layers ?? []) {
    canvas.save();
    canvas.translate(layer.x * renderWidth, layer.y * renderHeight);
    canvas.rotate(layer.rotation, 0, 0);
    canvas.scale(layer.scale, layer.scale);
    if (layer.type === 'text') {
      drawTextLayer(canvas, layer, renderWidth, renderHeight);
    } else if (layer.type === 'sticker') {
      canvas.restore();
      await drawStickerLayer(canvas, layer, renderWidth, renderHeight);
      continue;
    } else if (layer.type === 'drawing') {
      canvas.restore();
      // Render strokes on their own transparent surface so eraser strokes
      // clear earlier ink without punching transparent holes in the photo.
      const drawingSurface = Skia.Surface.MakeOffscreen(renderWidth, renderHeight);
      if (!drawingSurface) throw new Error('Skia could not allocate a drawing layer.');
      const drawingCanvas = drawingSurface.getCanvas();
      drawingCanvas.clear(Skia.Color('transparent'));
      drawDrawingLayer(drawingCanvas, layer, renderWidth, renderHeight);
      drawingSurface.flush();
      canvas.drawImage(drawingSurface.makeImageSnapshot(), 0, 0);
      continue;
    }
    canvas.restore();
  }
  surface.flush();
  const rendered = surface.makeImageSnapshot();
  // Keep the encoder input finite; NaN otherwise propagates through Math.min/Math.max.\n  const jpegQuality = Number.isFinite(quality) ? Math.round(Math.max(70, Math.min(100, quality))) : 96;\n  const bytes = rendered.encodeToBytes(ImageFormat.JPEG, jpegQuality);
  if (!bytes?.length) throw new Error('Skia failed to encode the rendered photo.');
  const output = new File(Paths.cache, `esogram-rendered-${Date.now()}.jpg`);
  await output.write(bytes);
  return {uri:output.uri,width:renderWidth,height:renderHeight,mimeType:'image/jpeg',renderer:'skia'};
}


/** Rasterize the editable creative layers into a transparent PNG for native video compositing. */
export async function renderVideoOverlay(
  layers: MediaEditRecipe['layers'],
  width: number,
  height: number,
): Promise<string | null> {
  if (!layers.length) return null;
  const renderWidth = Math.max(1, Math.round(width));
  const renderHeight = Math.max(1, Math.round(height));
  const surface = Skia.Surface.MakeOffscreen(renderWidth, renderHeight);
  if (!surface) throw new Error('Skia could not allocate a video overlay surface.');
  const canvas = surface.getCanvas();
  canvas.clear(Skia.Color('transparent'));
  for (const layer of layers) {
    if (layer.type === 'sticker') {
      await drawStickerLayer(canvas, layer, renderWidth, renderHeight);
      continue;
    }
    if (layer.type === 'drawing') {
      drawDrawingLayer(canvas, layer, renderWidth, renderHeight);
      continue;
    }
    canvas.save();
    canvas.translate(layer.x * renderWidth, layer.y * renderHeight);
    canvas.rotate(layer.rotation, 0, 0);
    canvas.scale(layer.scale, layer.scale);
    drawTextLayer(canvas, layer, renderWidth, renderHeight);
    canvas.restore();
  }
  surface.flush();
  const bytes = surface.makeImageSnapshot().encodeToBytes(ImageFormat.PNG);
  if (!bytes?.length) throw new Error('Skia failed to encode the video overlay.');
  const output = new File(Paths.cache, `esogram-video-overlay-${Date.now()}.png`);
  await output.write(bytes);
  return output.uri;
}


export type VideoOverlayLayerResult = { uri: string; x: number; y: number; width: number; height: number };

/** Rasterize one visual layer to a tight transparent image so native rotation pivots around the layer, not the video frame. */
export async function renderVideoOverlayLayer(
  layer: PhotoLayer,
  width: number,
  height: number,
): Promise<VideoOverlayLayerResult | null> {
  const renderWidth = Math.max(1, Math.round(width));
  const renderHeight = Math.max(1, Math.round(height));
  const fullUri = await renderVideoOverlay([{ ...layer, opacity: 1 }], renderWidth, renderHeight);
  if (!fullUri) return null;
  let contentWidth = renderWidth;
  let contentHeight = renderHeight;
  let centerX = layer.x * renderWidth;
  let centerY = layer.y * renderHeight;
  let localOffsetX = 0;
  let localOffsetY = 0;
  if (layer.type === 'sticker') {
    contentWidth = layer.width * layer.scale * renderWidth / 1080;
    contentHeight = layer.height * layer.scale * renderHeight / 1080;
  } else if (layer.type === 'text') {
    const fontSize = Math.max(8, layer.fontSize * renderWidth / 1080);
    const fontManager = Skia.FontMgr.System();
    const family = layer.fontFamily === 'System' ? 'sans-serif' : layer.fontFamily;
    const typeface = fontManager.matchFamilyStyle(family, FontStyle.Normal);
    const font = Skia.Font(typeface, fontSize);
    const measuredWidth = font.measureText(layer.text).width * layer.scale;
    localOffsetX = layer.alignment === 'left' ? measuredWidth / 2 : layer.alignment === 'right' ? -measuredWidth / 2 : 0;
    contentWidth = Math.max(fontSize, font.measureText(layer.text).width) * layer.scale + fontSize * 0.9 * layer.scale;
    contentHeight = fontSize * 1.8 * layer.scale;
  } else {
    const points = layer.strokes.flatMap(stroke => stroke.points);
    if (!points.length) return { uri: fullUri, x: 0.5, y: 0.5, width: renderWidth, height: renderHeight };
    const minX = Math.min(...points.map(point => point.x));
    const maxX = Math.max(...points.map(point => point.x));
    const minY = Math.min(...points.map(point => point.y));
    const maxY = Math.max(...points.map(point => point.y));
    const brush = Math.max(4, ...layer.strokes.map(stroke => stroke.width * Math.max(renderWidth, renderHeight) / 1080));
    const localX = (minX + maxX - 1) * renderWidth / 2;
    const localY = (minY + maxY - 1) * renderHeight / 2;
    const localWidth = Math.max(brush, (maxX - minX) * renderWidth + brush);
    const localHeight = Math.max(brush, (maxY - minY) * renderHeight + brush);
    const radians = layer.rotation * Math.PI / 180;
    centerX += (localX * Math.cos(radians) - localY * Math.sin(radians)) * layer.scale;
    centerY += (localX * Math.sin(radians) + localY * Math.cos(radians)) * layer.scale;
    contentWidth = localWidth * layer.scale;
    contentHeight = localHeight * layer.scale;
  }
  const radians = layer.rotation * Math.PI / 180;
  centerX += localOffsetX * Math.cos(radians) - localOffsetY * Math.sin(radians);
  centerY += localOffsetX * Math.sin(radians) + localOffsetY * Math.cos(radians);
  const rotatedWidth = Math.abs(contentWidth * Math.cos(radians)) + Math.abs(contentHeight * Math.sin(radians));
  const rotatedHeight = Math.abs(contentWidth * Math.sin(radians)) + Math.abs(contentHeight * Math.cos(radians));
  const padding = Math.max(8, Math.round(Math.max(contentWidth, contentHeight) * 0.12));
  const cropWidth = Math.max(1, Math.min(renderWidth, Math.ceil(rotatedWidth + padding * 2)));
  const cropHeight = Math.max(1, Math.min(renderHeight, Math.ceil(rotatedHeight + padding * 2)));
  const originX = Math.max(0, Math.min(renderWidth - cropWidth, Math.floor(centerX - cropWidth / 2)));
  const originY = Math.max(0, Math.min(renderHeight - cropHeight, Math.floor(centerY - cropHeight / 2)));
  const cropped = await ImageManipulator.manipulateAsync(fullUri, [{
    crop: { originX, originY, width: cropWidth, height: cropHeight },
  }], { compress: 1, format: ImageManipulator.SaveFormat.PNG });
  try { new File(fullUri).delete(); } catch { /* cache cleanup is best effort */ }
  return { uri: cropped.uri, x: (originX + cropWidth / 2) / renderWidth, y: (originY + cropHeight / 2) / renderHeight, width: cropWidth, height: cropHeight };
}
