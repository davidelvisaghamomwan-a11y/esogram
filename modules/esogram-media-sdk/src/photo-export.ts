import * as ImageManipulator from 'expo-image-manipulator';
import type { EsogramMediaAsset, MediaEditRecipe } from './types';
import { assertPhotoRecipeCanBeExported } from './photo-renderer';

export type PhotoExportResult = {
  uri: string;
  width: number;
  height: number;
  mimeType: 'image/jpeg';
};

/**
 * Creates a new local JPEG. Rotation and centered aspect-ratio crop are baked
 * into the output; the original camera/gallery file is never overwritten.
 */
export async function exportPhoto(
  asset: EsogramMediaAsset,
  recipe: MediaEditRecipe,
  quality = 0.96,
): Promise<PhotoExportResult> {
  if (asset.kind !== 'photo') throw new Error('Photo export only accepts photo assets.');
  assertPhotoRecipeCanBeExported(recipe);
  if (!asset.uri) throw new Error('The selected photo has no readable local URI.');

  const width = Math.max(1, Math.round(asset.width ?? 1));
  const height = Math.max(1, Math.round(asset.height ?? 1));
  const rotated = recipe.rotation === 90 || recipe.rotation === 270;
  const outputWidth = rotated ? height : width;
  const outputHeight = rotated ? width : height;
  const ratio = recipe.cropPreset === 'square' ? 1
    : recipe.cropPreset === 'portrait' ? 4 / 5
    : recipe.cropPreset === 'story' ? 9 / 16
    : outputWidth / outputHeight;

  let cropWidth = outputWidth;
  let cropHeight = outputHeight;
  if (outputWidth / outputHeight > ratio) cropWidth = Math.max(1, Math.round(outputHeight * ratio));
  else cropHeight = Math.max(1, Math.round(outputWidth / ratio));

  const actions: Array<
    { rotate: number } |
    { crop: { originX: number; originY: number; width: number; height: number } }
  > = [];
  if (recipe.rotation !== 0) actions.push({ rotate: recipe.rotation });
  if (recipe.cropPreset !== 'original') {
    actions.push({
      crop: {
        originX: Math.max(0, Math.floor((outputWidth - cropWidth) / 2)),
        originY: Math.max(0, Math.floor((outputHeight - cropHeight) / 2)),
        width: cropWidth,
        height: cropHeight,
      },
    });
  }

  const result = await ImageManipulator.manipulateAsync(asset.uri, actions, {
    compress: Math.max(0.5, Math.min(1, quality)),
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return { uri: result.uri, width: result.width, height: result.height, mimeType: 'image/jpeg' };
}
