import AudioMixer from '@esogram/audio-mixer';
import type { EsogramMediaAsset, MediaEditRecipe } from './types';
import { buildVideoTimelinePlan, createVideoTimelineFromRecipe } from './video-timeline';
import { renderVideoOverlay } from './photo-renderer';

export type VideoExportResult = {
  uri: string;
  durationMs: number;
  mimeType: 'video/mp4';
  renderer: 'native';
};

/** Render trims and creative overlays natively; Esogram's Reel publisher mixes the selected soundtrack once. */
export async function exportVideo(asset: EsogramMediaAsset, recipe: MediaEditRecipe): Promise<VideoExportResult> {
  if (asset.kind !== 'video' || recipe.kind !== 'video') throw new Error('Video export requires a video asset and video edit recipe.');
  if (!asset.uri) throw new Error('The selected video has no readable URI.');
  if (recipe.speed !== 1) throw new Error('Variable-speed rendering is not supported by the current native exporter yet. Set speed to 1× before exporting.');

  const plan = buildVideoTimelinePlan(createVideoTimelineFromRecipe(asset, recipe));
  const overlays: Array<{ imageUri: string; startMs: number; endMs: number; opacity: number }> = [];
  const overlayUri = await renderVideoOverlay(recipe.layers, asset.width ?? 1080, asset.height ?? 1920);
  if (overlayUri) overlays.push({ imageUri: overlayUri, startMs: 0, endMs: plan.outputDurationMs, opacity: 1 });

  const result = await AudioMixer.exportVideo(plan.sourceUri, {
    segments: plan.segments.map(segment => ({ startMs: segment.sourceStartMs, endMs: segment.sourceEndMs })),
    overlays,
  });
  if (!result.uri || !result.uri.startsWith('file://')) throw new Error('The native video renderer did not return a local MP4 file.');
  return { uri: result.uri, durationMs: result.durationMs, mimeType: 'video/mp4', renderer: 'native' };
}
