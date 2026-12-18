import AudioMixer from '@esogram/audio-mixer';
import { File } from 'expo-file-system';
import type { EsogramMediaAsset, MediaEditRecipe } from './types';
import { buildVideoTimelinePlan, createVideoTimelineFromRecipe, expandLoopingAudioTracks } from './video-timeline';
import { renderVideoOverlay, renderVideoOverlayLayer } from './photo-renderer';
import { normalizeLayerKeyframes } from './keyframes';

export type VideoExportResult = {
  uri: string;
  durationMs: number;
  mimeType: 'video/mp4';
  renderer: 'native';
};

/** Render static layers once and animate cropped visual layers natively during MP4 export. */
export async function exportVideo(asset: EsogramMediaAsset, recipe: MediaEditRecipe): Promise<VideoExportResult> {
  if (asset.kind !== 'video' || recipe.kind !== 'video') throw new Error('Video export requires a video asset and video edit recipe.');
  if (!asset.uri) throw new Error('The selected video has no readable URI.');
  const plan = buildVideoTimelinePlan(createVideoTimelineFromRecipe(asset, recipe));
  const overlays: Array<{
    imageUri: string; startMs: number; endMs: number; opacity: number;
    x?: number; y?: number; width?: number; height?: number; scale?: number; rotation?: number;
    keyframes?: Array<{ timeMs: number; x?: number; y?: number; scale?: number; rotation?: number; opacity?: number; easing?: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' }>;
  }> = [];
  const width = asset.width ?? 1080;
  const height = asset.height ?? 1920;
  const animated = recipe.layers.filter(layer => Boolean(layer.keyframes?.length));
  const staticLayers = recipe.layers.filter(layer => !layer.keyframes?.length);
  const staticOverlay = await renderVideoOverlay(staticLayers, width, height);
  if (staticOverlay) overlays.push({ imageUri: staticOverlay, startMs: 0, endMs: plan.outputDurationMs, opacity: 1 });
  for (const layer of animated) {
    // Drafts can outlive app versions; validate and canonicalize persisted keyframes before native export.
    const keyframes = normalizeLayerKeyframes(layer.keyframes ?? []);
    const renderedLayer = await renderVideoOverlayLayer(layer, width, height);
    if (!renderedLayer) continue;
    overlays.push({
      imageUri: renderedLayer.uri, startMs: 0, endMs: plan.outputDurationMs,
      opacity: layer.opacity, x: renderedLayer.x, y: renderedLayer.y, width: renderedLayer.width, height: renderedLayer.height, scale: layer.scale, rotation: layer.rotation,
      keyframes: keyframes.map(frame => ({
        timeMs: frame.timeMs,
        x: frame.x === undefined ? undefined : renderedLayer.x + (frame.x - layer.x),
        y: frame.y === undefined ? undefined : renderedLayer.y + (frame.y - layer.y),
        scale: frame.scale,
        rotation: frame.rotation, opacity: frame.opacity, easing: frame.easing,
      })),
    });
  }

  const audioTracks = expandLoopingAudioTracks(plan.audioTracks.map(track => {
    const sourceEndMs = track.sourceEndMs ?? track.sourceStartMs + plan.outputDurationMs;
    if (!track.uri.trim() || !Number.isFinite(sourceEndMs) || sourceEndMs <= track.sourceStartMs) {
      throw new Error(`Audio track "${track.id}" has an invalid source trim range.`);
    }
    return { ...track, sourceEndMs };
  }), plan.outputDurationMs).map(({ loop: _loop, ...track }) => ({
    ...track,
    // The native bridge requires a concrete source end even though the timeline model allows omission.
    sourceEndMs: track.sourceEndMs ?? track.sourceStartMs + plan.outputDurationMs,
  }));

  try {
    const result = await AudioMixer.exportVideo(plan.sourceUri, {
      segments: plan.segments.map(segment => ({ startMs: segment.sourceStartMs, endMs: segment.sourceEndMs, speed: segment.speed })),
      overlays,
      muted: plan.muted,
      audioTracks,
      transitions: plan.transitions,
    });
    if (!result.uri || !result.uri.startsWith('file://')) {
      throw new Error('The native video renderer did not return a local MP4 file.');
    }
    if (!Number.isFinite(result.durationMs) || result.durationMs <= 0) {
      try { new File(result.uri).delete(); } catch { /* invalid output cleanup is best effort */ }
      throw new Error('The native video renderer returned an MP4 with an invalid duration.');
    }
    return { uri: result.uri, durationMs: Math.round(result.durationMs), mimeType: 'video/mp4', renderer: 'native' };
  } finally {
    // Native export has completed or failed; discard only temporary overlay PNGs.
    overlays.forEach(overlay => {
      try { new File(overlay.imageUri).delete(); } catch { /* cache cleanup is best effort */ }
    });
  }
}
