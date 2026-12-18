import type { EsogramMediaAsset, MediaEditRecipe } from './types';
import { renderPhoto } from './photo-renderer';

export type PhotoExportResult = {
  uri: string;
  width: number;
  height: number;
  mimeType: 'image/jpeg';
  renderer: 'skia';
};

/** Export a fully rendered photo to a new local JPEG without modifying its source. */
export async function exportPhoto(
  asset: EsogramMediaAsset,
  recipe: MediaEditRecipe,
  quality = 96,
): Promise<PhotoExportResult> {
  return renderPhoto(asset, recipe, quality);
}
