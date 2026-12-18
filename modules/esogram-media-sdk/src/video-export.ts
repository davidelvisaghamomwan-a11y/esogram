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

  const audioTracks = plan.audioTracks.map(track => {
    const sourceEndMs = track.sourceEndMs ?? track.sourceStartMs + plan.outputDurationMs;
    if (!track.uri.trim() || !Number.isFinite(sourceEndMs) || sourceEndMs <= track.sourceStartMs) {
      throw new Error(`Audio track "${track.id}" has an invalid source trim range.`);
    }
    return {
      id: track.id,
      uri: track.uri,
      startAtMs: track.startAtMs,
      sourceStartMs: track.sourceStartMs,
      sourceEndMs,
      volume: track.volume,
    };
  });

  const result = await AudioMixer.exportVideo(plan.sourceUri, {
    segments: plan.segments.map(segment => ({ startMs: segment.sourceStartMs, endMs: segment.sourceEndMs, speed: segment.speed })),
    overlays,
    muted: plan.muted,
    audioTracks,
    transitions: plan.transitions,
  });
  if (!result.uri || !result.uri.startsWith('file://')) throw new Error('The native video renderer did not return a local MP4 file.');
  return { uri: result.uri, durationMs: result.durationMs, mimeType: 'video/mp4', renderer: 'native' };
}
