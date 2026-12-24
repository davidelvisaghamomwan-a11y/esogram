import AudioMixer, { isTimelineExportAvailable, type TimelineExportOptions } from '@esogram/audio-mixer';
import { deleteAsync } from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import type { AudioTrack, EditorClip, ExportSettings } from '@/src/types/create';
import { videoAdjustmentMatrix, videoDetailAdjustments, type VideoAdjustments } from './videoAdjustments';
import { mixVideoAudio } from './mixVideoAudio';

export type VideoSize = '1:1' | '3:4' | '4:5' | '9:16' | '16:9';
export const DEFAULT_VIDEO_SIZE: VideoSize = '9:16';
export const VIDEO_SIZE_VALUES: Record<VideoSize, number> = {
  '1:1': 1,
  '3:4': 3 / 4,
  '4:5': 4 / 5,
  '9:16': 9 / 16,
  '16:9': 16 / 9,
};
export const VIDEO_SIZE_OPTIONS: { id: VideoSize; label: string }[] = [
  { id: '1:1', label: '1:1' },
  { id: '3:4', label: '3:4' },
  { id: '4:5', label: '4:5' },
  { id: '9:16', label: '9:16' },
  { id: '16:9', label: '16:9' },
];

/** Video zoom and position inside its frame. x and y are shares of the frame size. */
export type VideoTransform = { scale: number; x: number; y: number };

type Timeline = {
  clips: EditorClip[];
  speed: number;
  cameraVolume: number;
  musicVolume: number;
  audio: AudioTrack | null;
  exportSettings: ExportSettings;
  /** Chosen video frame shape. Defaults to 9:16. */
  videoSize?: VideoSize;
  adjustments?: Partial<VideoAdjustments>;
  /** Video zoom and position inside the frame. */
  videoTransform?: VideoTransform | null;
  /** Output timeline times (ms) where a punch-zoom transition peaks. */
  punchZoomCentersMs?: number[];
  /** Full width of each punch-zoom window in ms. */
  punchZoomDurationMs?: number;
  magicZoomCentersMs?: number[];
  magicZoomStrength?: number;
  magicDriftStrength?: number;
};
export type TimelineOverlayFrame = { uri: string; start: number; end: number };
export type TimelineOverlay = {
  uri: string;
  start: number;
  end: number;
  /** Swap between these images at their times inside one native overlay (word highlight). */
  frames?: TimelineOverlayFrame[];
  /** Ramp the overlay in from clear to full over its window (used by transitions). */
  fadeIn?: boolean;
  /** Ramp the overlay out from full to clear over its window (used by transitions). */
  fadeOut?: boolean;
  pulsePeriodMs?: number;
};

export function timelineExportAvailability() {
  if (Platform.OS !== 'android') return 'Full timeline export is available in the Android app.';
  return isTimelineExportAvailable() ? null : 'Update Esogram for full timeline export.';
}

/** Clip coordinates belong to each source; overlay coordinates belong to the finished timeline. */
export function makeTimelineExportPlan(timeline: Timeline, overlays: TimelineOverlay[]) {
  const { clips, speed, exportSettings } = timeline;
  if (!clips.length) throw new Error('Choose a video clip first.');
  if (!Number.isFinite(speed) || speed < 0.25 || speed > 4) throw new Error('Choose a supported playback speed.');
  const segments = clips.map((clip) => {
    if (clip.type !== 'video' || !/^(file|content):\/\//.test(clip.uri) || !Number.isFinite(clip.sourceDuration)) {
      throw new Error('Replace missing or unsupported clips with videos from your phone.');
    }
    const startMs = Math.round(Math.max(0, clip.start) * 1000);
    const endMs = Math.round(Math.min(clip.sourceDuration, clip.end) * 1000);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs - startMs < 50) {
      throw new Error('A clip has an invalid trim range.');
    }
    const adjustments = clip.adjustments ?? timeline.adjustments;
    const colorMatrix = videoAdjustmentMatrix(adjustments);
    const detail = videoDetailAdjustments(adjustments);
    return {
      sourceUri: clip.uri, startMs, endMs,
      ...(colorMatrix ? { colorMatrix } : {}),
      ...(detail.sharpen || detail.vignette || detail.grain ? { detail } : {}),
    };
  });
  const durationMs = Math.round(segments.reduce((sum, clip) => sum + clip.endMs - clip.startMs, 0) / speed);
  const ratio = VIDEO_SIZE_VALUES[timeline.videoSize ?? DEFAULT_VIDEO_SIZE] ?? VIDEO_SIZE_VALUES[DEFAULT_VIDEO_SIZE];
  const requestedWidth = exportSettings.resolution === '4K' ? 2160 : 1080;
  // Keep 16:9 exact while giving the encoder even dimensions on both axes.
  const width = timeline.videoSize === '16:9' ? Math.round(requestedWidth / 32) * 32 : requestedWidth;
  const height = Math.round(width / ratio);
  const rawScale = timeline.videoTransform?.scale ?? 1;
  const scale = Number.isFinite(rawScale) ? Math.max(1, Math.min(6, rawScale)) : 1;
  const limit = (scale - 1) / 2;
  const clampOffset = (value: number | undefined) =>
    Number.isFinite(value) ? Math.max(-limit, Math.min(limit, value as number)) : 0;
  const options: TimelineExportOptions = {
    segments, width, height, speed,
    maxFrameRate: exportSettings.frameRate,
    cameraVolume: Math.max(0, Math.min(1, timeline.cameraVolume / 100)),
    videoScale: scale,
    videoOffsetX: scale > 1 ? clampOffset(timeline.videoTransform?.x) : 0,
    videoOffsetY: scale > 1 ? clampOffset(timeline.videoTransform?.y) : 0,
    ...(timeline.punchZoomCentersMs && timeline.punchZoomCentersMs.length > 0
      ? {
          punchZoomCentersMs: timeline.punchZoomCentersMs.filter((value) => Number.isFinite(value) && value >= 0),
          punchZoomDurationMs: Math.max(0, Math.min(2000, timeline.punchZoomDurationMs ?? 0)),
        }
      : {}),
    ...(timeline.magicZoomCentersMs?.length ? {
      magicZoomCentersMs: timeline.magicZoomCentersMs,
      magicZoomStrength: timeline.magicZoomStrength,
    } : {}),
    ...(timeline.magicDriftStrength ? { magicDriftStrength: timeline.magicDriftStrength } : {}),
    overlays: overlays.flatMap((layer): NonNullable<TimelineExportOptions['overlays']>[number][] => {
      if (layer.frames?.length) {
        const frames = layer.frames.flatMap((frame) => {
          const startMs = Math.round(Math.max(0, frame.start) * 1000);
          const endMs = Math.min(durationMs, Math.round(frame.end * 1000));
          return frame.uri && Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
            ? [{ imageUri: frame.uri, startMs, endMs }]
            : [];
        });
        if (!frames.length) return [];
        return [{
          imageUri: frames[0].imageUri,
          startMs: frames[0].startMs,
          endMs: frames[frames.length - 1].endMs,
          frames,
          opacity: 1,
        }];
      }
      const startMs = Math.round(Math.max(0, layer.start) * 1000);
      const endMs = Math.min(durationMs, Math.round(layer.end * 1000));
      if (!layer.uri || !Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return [];
      const windowMs = endMs - startMs;
      return [{
        imageUri: layer.uri,
        startMs,
        endMs,
        opacity: 1,
        ...(layer.pulsePeriodMs ? { pulsePeriodMs: layer.pulsePeriodMs } : {}),
        ...(layer.fadeIn ? { fadeInMs: windowMs } : {}),
        ...(layer.fadeOut ? { fadeOutMs: windowMs } : {}),
      }];
    }),
  };
  return { options, durationMs };
}

export async function deleteEditorTemp(uri: string) {
  await deleteAsync(uri, { idempotent: true }).catch(() => {});
}

/** Give Save and Publish the same rendered file; the caller releases it after use. */
export async function renderEditorTimeline(
  timeline: Timeline,
  overlays: TimelineOverlay[],
): Promise<{ uri: string; durationSec: number; width: number; height: number }> {
  const availability = timelineExportAvailability();
  if (availability) throw new Error(availability);
  const { options, durationMs } = makeTimelineExportPlan(timeline, overlays);
  const rendered = await AudioMixer.exportTimeline(options);
  const renderedDuration = rendered.durationMs > 0 ? rendered.durationMs : durationMs;
  const track = timeline.audio;
  const dimensions = { width: options.width, height: options.height };
  if (!track || timeline.musicVolume <= 0) {
    return { uri: rendered.uri, durationSec: renderedDuration / 1000, ...dimensions };
  }
  try {
    const mixed = await mixVideoAudio(rendered.uri, track.id, {
      musicStartMs: 0,
      musicDurationMs: Math.min(renderedDuration, track.duration * 1000),
      videoDurationMs: renderedDuration,
      videoVolume: 1,
      musicVolume: Math.max(0, Math.min(1, timeline.musicVolume / 100)),
    }, false);
    return { uri: mixed.uri, durationSec: (mixed.durationMs || renderedDuration) / 1000, ...dimensions };
  } finally {
    await deleteEditorTemp(rendered.uri);
  }
}
