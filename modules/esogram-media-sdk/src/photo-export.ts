import * as ImageManipulator from 'expo-image-manipulator';
import type { EsogramMediaAsset, MediaEditRecipe } from './types';

export type PhotoExportResult = {
  uri: string;
  width: number;
  height: number;
  mimeType: 'image/jpeg';
};

/**
 * Produces a new JPEG file for a photo draft. The source asset is never modified.
 * Crop and rotation are baked into the returned file. Tone filters/adjustments
 * will be added to the GPU renderer milestone; they are not falsely reported as
 * exported by this CPU-safe first implementation.
 */
export async function exportPhoto(
  asset: EsogramMediaAsset,
  recipe: MediaEditRecipe,
  quality = 0.96,
): Promise<PhotoExportResult> {
  if (asset.kind !== 'photo') throw new Error('Photo export only accepts photo assets.');
  if (!asset.uri) throw new Error('The selected photo has no readable local URI.');

  const width = Math.max(1, asset.width ?? 1);
  const height = Math.max(1, asset.height ?? 1);
  const rotated = recipe.rotation === 90 || recipe.rotation === 270;
  const sourceWidth = rotated ? height : width;
  const sourceHeight = rotated ? width : height;
  const ratio = recipe.cropPreset === 'square' ? 1
    : recipe.cropPreset === 'portrait' ? 4 / 5
    : recipe.cropPreset === 'story' ? 9 / 16
    : sourceWidth / sourceHeight;

  let cropWidth = sourceWidth;
  let cropHeight = sourceHeight;
  if (sourceWidth / sourceHeight > ratio) cropWidth = Math.round(sourceHeight * ratio);
  else cropHeight = Math.round(sourceWidth / ratio);

  const actions: ImageManipulator.Action[] = [];
  if (recipe.rotation !== 0) actions.push({ rotate: recipe.rotation });
  if (recipe.cropPreset !== 'original') {
    actions.push({
      crop: {
        originX: Math.max(0, Math.floor((width - cropWidth) / 2)),
        originY: Math.max(0, Math.floor((height - cropHeight) / 2)),
        width: Math.min(width, cropWidth),
        height: Math.min(height, cropHeight),
      },
    });
  }

  const result = await ImageManipulator.manipulateAsync(asset.uri, actions, {
    compress: Math.max(0.5, Math.min(1, quality)),
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return { uri: result.uri, width: result.width, height: result.height, mimeType: 'image/jpeg' };
}
