import AudioMixer, { isTimelineExportAvailable, type TimelineExportOptions } from '@esogram/audio-mixer';
import { deleteAsync } from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import type { AudioTrack, EditorClip, ExportSettings } from '@/src/types/create';
import { mixVideoAudio } from './mixVideoAudio';

type Timeline = {
  clips: EditorClip[];
  effect?: import('@/src/types/create').EffectName;
  speed: number;
  cameraVolume: number;
  musicVolume: number;
  audio: AudioTrack | null;
  voiceoverUri?: string | null;
  effectUri?: string | null;
  voiceoverVolume?: number;
  exportSettings: ExportSettings;
};
export type TimelineOverlay = { uri: string; start: number; end: number; animation?: string; anchorX?: number; anchorY?: number };

export function timelineExportAvailability() {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return 'Full timeline export requires the Android app or iOS app.';
  return isTimelineExportAvailable() ? null : 'Update Esogram for full timeline export.';
}

/** Clip coordinates belong to each source; overlay coordinates belong to the finished timeline. */
export function makeTimelineExportPlan(timeline: Timeline, overlays: TimelineOverlay[]) {
  const { clips, speed, exportSettings } = timeline;
  if (!clips.length) throw new Error('Choose a video clip first.');
  if (!Number.isFinite(speed) || speed < 0.25 || speed > 4) throw new Error('Choose a supported playback speed.');
  const segments = clips.map((clip) => {
    if ((clip.type !== 'video' && clip.type !== 'photo') || !/^(file|content):\/\//.test(clip.uri) || !Number.isFinite(clip.sourceDuration)) {
      throw new Error('Replace missing or unsupported clips with videos from your phone.');
    }
    const startMs = Math.round(Math.max(0, clip.start) * 1000);
    const endMs = Math.round(Math.min(clip.sourceDuration, clip.end) * 1000);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs - startMs < 50) {
      throw new Error('A clip has an invalid trim range.');
    }
    const grade = { ...clip.adjustments };
    const add = (key: 'contrast' | 'saturation' | 'brightness', value: number) => {
      grade[key] = Math.max(-1, Math.min(1, (grade[key] ?? 0) + value));
    };
    switch (timeline.effect) {
      case '4K': add('contrast', 0.12); add('saturation', 0.08); break;
      case '8K': add('contrast', 0.22); add('saturation', 0.15); add('brightness', 0.04); break;
      case 'Blur': add('brightness', -0.03); add('contrast', -0.14); add('saturation', -0.1); break;
      case 'Glitch': add('contrast', 0.22); add('saturation', 0.45); break;
    }
    return { ...grade, sourceUri: clip.uri, startMs, endMs, ...(clip.type === 'photo' ? { photo: true } : {}) };
  });
  const durationMs = Math.round(segments.reduce((sum, clip) => sum + clip.endMs - clip.startMs, 0) / speed);
  const width = exportSettings.resolution === '4K' ? 2160 : 1080;
  const height = width * 16 / 9;
  const options: TimelineExportOptions = {
    segments, width, height, speed, effect: timeline.effect ?? 'Normal',
    maxFrameRate: exportSettings.frameRate,
    cameraVolume: Math.max(0, Math.min(1, timeline.cameraVolume / 100)),
    overlays: overlays.flatMap((layer) => {
      const startMs = Math.round(Math.max(0, layer.start) * 1000);
      const endMs = Math.min(durationMs, Math.round(layer.end * 1000));
      return layer.uri && Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
        ? [{ imageUri: layer.uri, startMs, endMs, opacity: 1, ...(layer.animation && layer.animation !== 'None' ? { animation: layer.animation, anchorX: layer.anchorX, anchorY: layer.anchorY } : {}) }]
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
  let rendered = await AudioMixer.exportTimeline(options);
  for (const [uri, volume] of [
    [timeline.voiceoverUri, timeline.voiceoverVolume ?? 100],
    [timeline.effectUri, 100],
  ] as const) {
    if (!uri || volume <= 0) continue;
    const intermediate = rendered.uri;
    const length = rendered.durationMs || durationMs;
    try {
      rendered = await AudioMixer.mix(intermediate, uri, {
        musicStartMs: 0, musicDurationMs: length, videoDurationMs: length, videoVolume: 1,
        musicVolume: Math.min(1, volume / 100),
      });
    } finally {
      await deleteEditorTemp(intermediate);
    }
  }
  const renderedDuration = rendered.durationMs > 0 ? rendered.durationMs : durationMs;
  const track = timeline.audio;
  const dimensions = { width: options.width, height: options.height };
  if (!track || timeline.musicVolume <= 0) {
    return { uri: rendered.uri, durationSec: renderedDuration / 1000, ...dimensions };
  }
  try {
    const mixed = await mixVideoAudio(rendered.uri, track.id, {
      musicStartMs: Math.round((track.startSeconds ?? 0) * 1000),
      musicDurationMs: Math.min(renderedDuration, (track.duration - (track.startSeconds ?? 0)) * 1000),
      videoDurationMs: renderedDuration,
      videoVolume: 1,
      musicVolume: Math.max(0, Math.min(1, timeline.musicVolume / 100)),
    }, false);
    return { uri: mixed.uri, durationSec: (mixed.durationMs || renderedDuration) / 1000, ...dimensions };
  } finally {
    await deleteEditorTemp(rendered.uri);
  }
}
