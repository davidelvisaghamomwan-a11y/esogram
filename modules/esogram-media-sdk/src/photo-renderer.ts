import { ImageFormat, Skia } from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import type { EsogramMediaAsset, MediaEditRecipe } from './types';

export type PhotoRenderResult = {
  uri: string;
  width: number;
  height: number;
  mimeType: 'image/jpeg';
  renderer: 'skia';
};

type Matrix = number[];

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
  const saturation: Matrix = [
    r+sat,g,b,0,0, r,g+sat,b,0,0, r,g,b+sat,0,0, 0,0,0,1,0,
  ];
  const contrast = clamp(1 + recipe.contrast / 100, 0, 3);
  const brightness = clamp(recipe.brightness / 100, -1, 1);
  const offset = 0.5 * (1 - contrast) + brightness;
  const adjustment: Matrix = [
    contrast,0,0,0,offset, 0,contrast,0,0,offset,
    0,0,contrast,0,offset, 0,0,0,1,0,
  ];
  return multiply(adjustment, multiply(saturation, filter));
}

/**
 * Geometry is normalized first; Skia then applies the final per-pixel color
 * transform and encodes a new file. The original source is never overwritten.
 */
export async function renderPhoto(
  asset: EsogramMediaAsset,
  recipe: MediaEditRecipe,
  quality = 96,
): Promise<PhotoRenderResult> {
  if (asset.kind !== 'photo') throw new Error('Photo renderer only accepts photo assets.');
  if (!asset.uri) throw new Error('The selected photo has no readable local URI.');

  const sourceData = await Skia.Data.fromURI(asset.uri);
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
  const data = await Skia.Data.fromURI(geometry.uri);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) throw new Error('Skia could not decode the selected photo.');

  const renderWidth = image.width(), renderHeight = image.height();
  const surface = Skia.Surface.MakeOffscreen(renderWidth, renderHeight);
  if (!surface) throw new Error('Skia could not allocate a photo rendering surface.');

  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColorFilter(Skia.ColorFilter.MakeMatrix(createPhotoColorMatrix(recipe)));
  surface.getCanvas().clear(Skia.Color('transparent'));
  surface.getCanvas().drawImage(image, 0, 0, paint);
  surface.flush();

  const rendered = surface.makeImageSnapshot();
  const bytes = rendered.encodeToBytes(ImageFormat.JPEG, Math.max(70, Math.min(100, quality)));
  if (!bytes?.length) throw new Error('Skia failed to encode the rendered photo.');

  const output = new File(Paths.cache, `esogram-rendered-${Date.now()}.jpg`);
  await output.write(bytes);
  return {uri:output.uri,width:renderWidth,height:renderHeight,mimeType:'image/jpeg',renderer:'skia'};
}
