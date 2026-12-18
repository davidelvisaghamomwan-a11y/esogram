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

/** Render the edited picture, timed overlays and selected soundtrack in one native export. */
export async function exportVideo(asset: EsogramMediaAsset, recipe: MediaEditRecipe): Promise<VideoExportResult> {
  if (asset.kind !== 'video' || recipe.kind !== 'video') throw new Error('Video export requires a video asset and video edit recipe.');
  if (!asset.uri) throw new Error('The selected video has no readable URI.');
  const plan = buildVideoTimelinePlan(createVideoTimelineFromRecipe(asset, recipe));
  const overlays: Array<{ imageUri: string; startMs: number; endMs: number; opacity: number }> = [];
  const overlayUri = await renderVideoOverlay(recipe.layers, asset.width ?? 1080, asset.height ?? 1920);
  if (overlayUri) overlays.push({ imageUri: overlayUri, startMs: 0, endMs: plan.outputDurationMs, opacity: 1 });

  const musicTrack = recipe.musicTrack;
  if (musicTrack && (!musicTrack.uri.trim() || !Number.isFinite(musicTrack.durationMs) || musicTrack.durationMs <= 0)) {
    throw new Error('The selected soundtrack has no valid audio file or duration.');
  }

  const musicStartMs = recipe.musicStartMs ?? 0;
  const musicEndMs = recipe.musicEndMs > musicStartMs ? recipe.musicEndMs : musicTrack?.durationMs ?? 0;
  const musicDurationMs = musicTrack ? musicEndMs - musicStartMs : 0;
  if (musicTrack && musicDurationMs <= 0) throw new Error('Choose a valid soundtrack trim range before exporting.');

  const result = await AudioMixer.exportVideo(plan.sourceUri, {
    segments: plan.segments.map(segment => ({ startMs: segment.sourceStartMs, endMs: segment.sourceEndMs, speed: segment.speed })),
    overlays,
    muted: plan.muted,
    musicUri: musicTrack?.uri,
    musicStartMs,
    musicDurationMs,
    musicVolume: recipe.musicVolume ?? 1,
  });
  if (!result.uri || !result.uri.startsWith('file://')) throw new Error('The native video renderer did not return a local MP4 file.');
  return { uri: result.uri, durationMs: result.durationMs, mimeType: 'video/mp4', renderer: 'native' };
}
