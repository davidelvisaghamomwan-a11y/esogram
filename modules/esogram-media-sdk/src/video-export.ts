import AudioMixer from '@esogram/audio-mixer';
import type { EsogramMediaAsset, MediaEditRecipe } from './types';
import { buildVideoTimelinePlan, createVideoTimelineFromRecipe } from './video-timeline';
import { renderVideoOverlay } from './photo-renderer';
import { evaluateAnimatedLayers } from './keyframes';
import { buildAnimationFrameSamples } from './animation-export';

export type VideoExportResult = {
  uri: string;
  durationMs: number;
  mimeType: 'video/mp4';
  renderer: 'native';
};

/** Render static layers once and animated layers as timed native overlay frames. */
export async function exportVideo(asset: EsogramMediaAsset, recipe: MediaEditRecipe): Promise<VideoExportResult> {
  if (asset.kind !== 'video' || recipe.kind !== 'video') throw new Error('Video export requires a video asset and video edit recipe.');
  if (!asset.uri) throw new Error('The selected video has no readable URI.');
  const plan = buildVideoTimelinePlan(createVideoTimelineFromRecipe(asset, recipe));
  const overlays: Array<{ imageUri: string; startMs: number; endMs: number; opacity: number }> = [];
  const width = asset.width ?? 1080;
  const height = asset.height ?? 1920;
  const animated = recipe.layers.filter(layer => Boolean(layer.keyframes?.length));
  const staticLayers = recipe.layers.filter(layer => !layer.keyframes?.length);
  const staticOverlay = await renderVideoOverlay(staticLayers, width, height);
  if (staticOverlay) overlays.push({ imageUri: staticOverlay, startMs: 0, endMs: plan.outputDurationMs, opacity: 1 });

  if (animated.length) {
    // 15 fps gives smooth mobile motion while keeping PNG count and export memory bounded.
    const samples = buildAnimationFrameSamples(plan.outputDurationMs, 15);
    for (const sample of samples) {
      const resolved = evaluateAnimatedLayers(animated, sample.startMs);
      for (const layer of resolved) {
        const imageUri = await renderVideoOverlay([layer], width, height);
        if (imageUri) overlays.push({ imageUri, startMs: sample.startMs, endMs: sample.endMs, opacity: 1 });
      }
    }
  }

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
