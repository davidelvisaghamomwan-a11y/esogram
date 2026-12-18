import type { MediaEditRecipe } from './types';

/**
 * Photo renderer capability contract.
 *
 * Export must never silently discard an edit. Until the pixel renderer is
 * available, this function identifies recipe operations that the current
 * ImageManipulator backend cannot bake into the output.
 */
export type PhotoRenderCapability =
  | 'crop'
  | 'rotation'
  | 'filter'
  | 'brightness'
  | 'contrast'
  | 'saturation'
  | 'text'
  | 'stickers';

export function getUnsupportedPhotoEdits(
  recipe: MediaEditRecipe,
): PhotoRenderCapability[] {
  const unsupported: PhotoRenderCapability[] = [];

  if (recipe.filter !== 'original' || recipe.filterIntensity !== 100) {
    unsupported.push('filter');
  }
  if (recipe.brightness !== 0) unsupported.push('brightness');
  if (recipe.contrast !== 0) unsupported.push('contrast');
  if (recipe.saturation !== 0) unsupported.push('saturation');

  return unsupported;
}

export function assertPhotoRecipeCanBeExported(recipe: MediaEditRecipe): void {
  const unsupported = getUnsupportedPhotoEdits(recipe);
  if (unsupported.length > 0) {
    const labels = unsupported.join(', ');
    throw new Error(
      `These photo edits are not yet rendered into the exported image: ${labels}. Your original photo is safe; please reset these edits before exporting.`,
    );
  }
}
