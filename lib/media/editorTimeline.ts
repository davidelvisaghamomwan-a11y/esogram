import AudioMixer, { isTimelineExportAvailable, type TimelineExportOptions } from '@esogram/audio-mixer';
import { deleteAsync } from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import type { AudioTrack, EditorClip, ExportSettings } from '@/src/types/create';
import { mixVideoAudio } from './mixVideoAudio';

type Timeline = {
  clips: EditorClip[];
  speed: number;
  cameraVolume: number;
  musicVolume: number;
  audio: AudioTrack | null;
  exportSettings: ExportSettings;
};
export type TimelineOverlay = { uri: string; start: number; end: number };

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
    return { sourceUri: clip.uri, startMs, endMs };
  });
  const durationMs = Math.round(segments.reduce((sum, clip) => sum + clip.endMs - clip.startMs, 0) / speed);
  const width = exportSettings.resolution === '4K' ? 2160 : 1080;
  const height = width * 16 / 9;
  const options: TimelineExportOptions = {
    segments, width, height, speed,
    maxFrameRate: exportSettings.frameRate,
    cameraVolume: Math.max(0, Math.min(1, timeline.cameraVolume / 100)),
    overlays: overlays.flatMap((layer) => {
      const startMs = Math.round(Math.max(0, layer.start) * 1000);
      const endMs = Math.min(durationMs, Math.round(layer.end * 1000));
      return layer.uri && Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
        ? [{ imageUri: layer.uri, startMs, endMs, opacity: 1 }]
        : [];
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
