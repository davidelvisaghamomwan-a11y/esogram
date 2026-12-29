import AudioMixer, { isTimelineExportAvailable, type TimelineExportOptions, type VideoVoiceFilter } from '@esogram/audio-mixer';
import { deleteAsync } from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import type { AudioTrack, EditorClip, ExportSettings, VideoOverlay } from '@/src/types/create';
import { combineVideoColorMatrices, videoAdjustmentMatrix, videoDetailAdjustments, videoFilterMatrix, videoNoiseReduction, type VideoAdjustments, type VideoFilterLook } from './videoAdjustments';
import { mixVideoAudio } from './mixVideoAudio';
import { resolvePlaybackSpeed } from './playbackSpeed';
import { makeSpeedCurveExportSchedule, speedCurveBoundsMs } from './speedCurveExport';
import type { SpeedCurvePoint } from './speedCurve';

export type VideoSize = '1:1' | '3:4' | '4:3' | '4:5' | '9:16' | '16:9';
export const DEFAULT_VIDEO_SIZE: VideoSize = '3:4';
export const VIDEO_SIZE_VALUES: Record<VideoSize, number> = {
  '1:1': 1,
  '3:4': 3 / 4,
  '4:3': 4 / 3,
  '4:5': 4 / 5,
  '9:16': 9 / 16,
  '16:9': 16 / 9,
};
export const VIDEO_SIZE_OPTIONS: { id: VideoSize; label: string }[] = [
  { id: '1:1', label: '1:1' },
  { id: '3:4', label: '3:4' },
  { id: '4:3', label: '4:3' },
  { id: '4:5', label: '4:5' },
  { id: '9:16', label: '9:16' },
  { id: '16:9', label: '16:9' },
];

/** Video zoom and position inside its frame. x and y are shares of the frame size. */
export type VideoTransform = { scale: number; x: number; y: number };

type Timeline = {
  clips: EditorClip[];
  videoOverlays?: VideoOverlay[];
  /** Optional source-time curves keyed by clip ID; native support is capability gated. */
  speedCurves?: Record<string, readonly SpeedCurvePoint[]>;
  /** Per-clip original-audio levels keyed by clip ID; missing means full level. */
  clipVolumes?: Record<string, number>;
  /** Original-audio pitch factors keyed by clip ID; native support is capability gated. */
  voicePitches?: Record<string, number>;
  /** Original-audio filters keyed by clip ID; native support is capability gated. */
  voiceFilters?: Record<string, VideoVoiceFilter>;
  speed: number;
  cameraVolume: number;
  musicVolume: number;
  /** Added music fade in and fade out, in seconds. */
  musicFadeIn?: number;
  musicFadeOut?: number;
  audio: AudioTrack | null;
  exportSettings: ExportSettings;
  /** Chosen video frame shape. Defaults to 3:4. */
  videoSize?: VideoSize;
  adjustments?: Partial<VideoAdjustments>;
  /** Filter preview tone by clip ID, applied before the clip's adjustments. */
  filterLooks?: Record<string, VideoFilterLook>;
  /** Online .cube filter matrices by clip ID, applied after the built-in filter. */
  onlineFilterMatrices?: Record<string, number[]>;
  /** Video zoom and position inside the frame. */
  videoTransform?: VideoTransform | null;
  /** Output timeline times (ms) where a punch-zoom transition peaks. */
  punchZoomCentersMs?: number[];
  /** Full width of each punch-zoom window in ms. */
  punchZoomDurationMs?: number;
  magicZoomCentersMs?: number[];
  magicZoomStrength?: number;
  magicDriftStrength?: number;
  /** Four effect windows in output seconds. */
  fourEffectWindows?: { start: number; end: number; strength: number }[];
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


/** Validate and convert editor overlay layers for a native timeline export. */
export function makeVideoLayerOptions(overlays: VideoOverlay[], durationMs: number) {
  if (overlays.length > 3) throw new Error('Use up to three video overlays.');
  return overlays.map((layer) => {
    const values = [layer.sourceStart, layer.sourceDuration, layer.start, layer.end, layer.width, layer.height, layer.x, layer.y, layer.scale, layer.rotation];
    if (!/^(file|content):\/\//.test(layer.uri) || values.some((value) => !Number.isFinite(value)) ||
        layer.sourceStart < 0 || layer.start < 0 || layer.end - layer.start < 0.02 || layer.end * 1000 > durationMs + 1 ||
        layer.sourceStart + layer.end - layer.start > layer.sourceDuration + 0.001 || layer.width <= 0 || layer.height <= 0 ||
        layer.x < 0 || layer.x > 1 || layer.y < 0 || layer.y > 1 || layer.scale < 0.25 || layer.scale > 4) {
      throw new Error('The video overlay is invalid. Remove it and try again.');
    }
    return { uri: layer.uri, ...(layer.photo ? { isPhoto: true } : {}), sourceStartMs: Math.round(layer.sourceStart * 1000), startMs: Math.round(layer.start * 1000),
      endMs: Math.round(layer.end * 1000), width: layer.width, height: layer.height, x: layer.x, y: layer.y,
      scale: layer.scale, rotation: layer.rotation };
  });
}

/** Clip coordinates belong to each source; overlay coordinates belong to the finished timeline. */
export function makeTimelineExportPlan(timeline: Timeline, overlays: TimelineOverlay[]) {
  const { clips, speed, exportSettings } = timeline;
  if (!clips.length) throw new Error('Choose a video clip first.');
  if (!Number.isFinite(speed) || speed < 0.25 || speed > 4) throw new Error('Choose a supported playback speed.');
  for (const id of Object.keys(timeline.speedCurves ?? {})) {
    if (clips.filter((clip) => clip.id === id).length !== 1) throw new Error('A speed curve clip is missing or duplicated.');
  }
  for (const id of Object.keys(timeline.voicePitches ?? {})) {
    if (!id || clips.filter((clip) => clip.id === id).length !== 1) throw new Error('A voice effect clip is missing or duplicated.');
  }
  for (const id of Object.keys(timeline.voiceFilters ?? {})) {
    if (!id || clips.filter((clip) => clip.id === id).length !== 1) throw new Error('A voice effect clip is missing or duplicated.');
  }
  let totalDurationMs = 0;
  const clipAnimations: { startMs: number; endMs: number; type: 'Zoom in' | 'Zoom out' | 'Pulse' | 'Bounce' | 'Shake' }[] = [];
  const segments = clips.map((clip) => {
    if (clip.type !== 'video' || !/^(file|content):\/\//.test(clip.uri) || !Number.isFinite(clip.sourceDuration)) {
      throw new Error('Replace missing or unsupported clips with videos from your phone.');
    }
    if (clip.mirrorX !== undefined && typeof clip.mirrorX !== 'boolean') throw new Error('Invalid flip setting.');
    if (clip.mirrorY !== undefined && typeof clip.mirrorY !== 'boolean') throw new Error('Invalid flip setting.');
    if (clip.animation !== undefined && !['None', 'Zoom in', 'Zoom out', 'Pulse', 'Bounce', 'Shake'].includes(clip.animation)) {
      throw new Error('Invalid clip animation.');
    }
    const freezeFrame = clip.freezeFrameUri !== undefined;
    if (freezeFrame && (typeof clip.freezeFrameUri !== 'string' || !/^(file|content):\/\//.test(clip.freezeFrameUri) ||
      typeof clip.freezeDuration !== 'number' || !Number.isFinite(clip.freezeDuration) ||
      clip.freezeDuration < 0.5 || clip.freezeDuration > 10)) {
      throw new Error('Invalid freeze frame.');
    }
    const hasMappedCurve = timeline.speedCurves && Object.prototype.hasOwnProperty.call(timeline.speedCurves, clip.id);
    const hasClipCurve = clip.speedCurve !== undefined;
    if (hasClipCurve && (!clip.id || clips.filter((item) => item.id === clip.id).length !== 1)) throw new Error('A speed curve clip is missing or duplicated.');
    if (hasMappedCurve && hasClipCurve) throw new Error('A speed curve has conflicting sources.');
    const curvePoints = hasMappedCurve ? timeline.speedCurves?.[clip.id] : clip.speedCurve;
    if ((hasMappedCurve || hasClipCurve) && !Array.isArray(curvePoints)) throw new Error('Invalid speed curve.');
    if (freezeFrame && (hasMappedCurve || hasClipCurve || clip.reverse || clip.editSpeed !== undefined)) {
      throw new Error('A freeze frame cannot use speed or reverse.');
    }
    const hasMappedPitch = timeline.voicePitches && Object.prototype.hasOwnProperty.call(timeline.voicePitches, clip.id);
    const hasClipPitch = clip.voicePitch !== undefined;
    if (hasClipPitch && (!clip.id || clips.filter((item) => item.id === clip.id).length !== 1)) throw new Error('A voice effect clip is missing or duplicated.');
    if (hasMappedPitch && hasClipPitch) throw new Error('A voice effect has conflicting sources.');
    const hasVoicePitch = hasMappedPitch || hasClipPitch;
    const voicePitch = hasMappedPitch ? timeline.voicePitches?.[clip.id] : clip.voicePitch;
    if (hasVoicePitch && (typeof voicePitch !== 'number' || !Number.isFinite(voicePitch) || voicePitch < 0.5 || voicePitch > 2)) {
      throw new Error('Invalid voice effect pitch.');
    }
    const hasMappedFilter = timeline.voiceFilters && Object.prototype.hasOwnProperty.call(timeline.voiceFilters, clip.id);
    const hasClipFilter = clip.voiceFilter !== undefined;
    if (hasClipFilter && (!clip.id || clips.filter((item) => item.id === clip.id).length !== 1)) throw new Error('A voice effect clip is missing or duplicated.');
    if (hasMappedFilter && hasClipFilter) throw new Error('A voice effect has conflicting sources.');
    const hasVoiceFilter = hasMappedFilter || hasClipFilter;
    const voiceFilter = hasMappedFilter ? timeline.voiceFilters?.[clip.id] : clip.voiceFilter;
    if (clip.reverse !== undefined && typeof clip.reverse !== 'boolean') throw new Error('Invalid reverse setting.');
    if (clip.reverse && curvePoints) throw new Error('Remove the speed curve before reversing a clip.');
    if (clip.motionBlur !== undefined && (!clip.id || clips.filter((item) => item.id === clip.id).length !== 1 ||
      typeof clip.motionBlur !== 'number' || !Number.isFinite(clip.motionBlur) || clip.motionBlur < 0 || clip.motionBlur > 1)) {
      throw new Error('Invalid motion blur strength.');
    }
    if (clip.backgroundImageUri !== undefined && (typeof clip.backgroundImageUri !== 'string' ||
      !/^(file|content):\/\//.test(clip.backgroundImageUri))) {
      throw new Error('Choose a local photo as the video background.');
    }
    if (clip.backgroundVideoUri !== undefined && (typeof clip.backgroundVideoUri !== 'string' ||
      !/^(file|content):\/\//.test(clip.backgroundVideoUri))) {
      throw new Error('Choose a local video as the video background.');
    }
    if (clip.backgroundImageUri !== undefined && clip.backgroundVideoUri !== undefined) {
      throw new Error('Choose one green-screen background for each clip.');
    }
    const backgroundTransform = clip.backgroundTransform;
    if (backgroundTransform !== undefined && (!clip.backgroundImageUri && !clip.backgroundVideoUri ||
      typeof backgroundTransform.scale !== 'number' || !Number.isFinite(backgroundTransform.scale) || backgroundTransform.scale < 0.5 || backgroundTransform.scale > 1.5 ||
      typeof backgroundTransform.x !== 'number' || !Number.isFinite(backgroundTransform.x) || Math.abs(backgroundTransform.x) > 0.5 ||
      typeof backgroundTransform.y !== 'number' || !Number.isFinite(backgroundTransform.y) || Math.abs(backgroundTransform.y) > 0.5)) {
      throw new Error('Invalid green-screen position.');
    }
    const hasBackgroundTransform = backgroundTransform !== undefined &&
      (backgroundTransform.scale !== 1 || backgroundTransform.x !== 0 || backgroundTransform.y !== 0);
    if (hasVoiceFilter && (hasVoicePitch || !['robot', 'megaphone', 'echo', 'vibrato'].includes(voiceFilter as string))) {
      throw new Error('Invalid voice effect filter.');
    }
    const bounds = freezeFrame ? { startMs: 0, endMs: Math.round(clip.freezeDuration! * 1000) } : curvePoints ? speedCurveBoundsMs(clip.sourceDuration, clip.start, clip.end) : {
      startMs: Math.round(Math.max(0, clip.start) * 1000), endMs: Math.round(Math.min(clip.sourceDuration, clip.end) * 1000),
    };
    const { startMs, endMs } = bounds;
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs - startMs < 50) {
      throw new Error('A clip has an invalid trim range.');
    }
    const playbackSpeed = freezeFrame ? 1 : resolvePlaybackSpeed(speed, clip.initialSpeed, clip.editSpeed);
    const curve = curvePoints ? makeSpeedCurveExportSchedule(curvePoints, clip.sourceDuration, startMs, endMs,
      speed * (clip.initialSpeed ?? 1) * (clip.editSpeed ?? 1)) : null;
    const clipOutputMs = freezeFrame ? endMs - startMs : curve ? curve.durationMs : (endMs - startMs) / playbackSpeed;
    const clipStartOutputMs = totalDurationMs;
    totalDurationMs += clipOutputMs;
    if (clip.animation && clip.animation !== 'None') {
      clipAnimations.push({
        startMs: Math.round(clipStartOutputMs), endMs: Math.round(totalDurationMs), type: clip.animation,
      });
    }
    const adjustments = clip.adjustments ?? timeline.adjustments;
    const filterMatrix = videoFilterMatrix(timeline.filterLooks?.[clip.id]);
    const onlineMatrix = timeline.onlineFilterMatrices?.[clip.id];
    const builtInAndOnline = combineVideoColorMatrices(filterMatrix, onlineMatrix);
    const colorMatrix = combineVideoColorMatrices(builtInAndOnline, videoAdjustmentMatrix(adjustments));
    if (builtInAndOnline && colorMatrix?.some((value) => !Number.isFinite(value) || Math.abs(value) > 8)) {
      throw new Error('This filter and adjustment combination is too strong to export. Reduce an adjustment and try again.');
    }
    const detail = videoDetailAdjustments(adjustments);
    if (freezeFrame) {
      return {
        sourceUri: clip.freezeFrameUri as string, startMs: 0, endMs, still: true,
        ...(clip.mirrorX ? { flipHorizontal: true } : {}),
        ...(clip.mirrorY ? { flipVertical: true } : {}),
        ...(colorMatrix ? { colorMatrix } : {}),
        ...(detail.sharpen || detail.vignette || detail.grain ? { detail } : {}),
      };
    }
    const clipVolume = timeline.clipVolumes?.[clip.id] ?? clip.volume;
    if (clipVolume !== undefined && (!Number.isFinite(clipVolume) || clipVolume < 0 || clipVolume > 1)) {
      throw new Error('A clip has an invalid volume.');
    }
    const noiseReduction = videoNoiseReduction(adjustments);
    return {
      sourceUri: clip.uri, startMs, endMs,
      ...(clip.mirrorX ? { flipHorizontal: true } : {}),
      ...(clip.mirrorY ? { flipVertical: true } : {}),
      ...(curve ? { speedCurve: curve.changes } : playbackSpeed !== speed ? { playbackSpeed } : {}),
      ...(hasVoicePitch ? { voicePitch } : {}),
      ...(hasVoiceFilter ? { voiceFilter } : {}),
      ...(clip.reverse ? { volume: 0, reverse: true } : clipVolume !== undefined ? { volume: clipVolume } : {}),
      ...(clip.motionBlur !== undefined ? { motionBlur: clip.motionBlur } : {}),
      ...(clip.backgroundImageUri !== undefined ? { backgroundImageUri: clip.backgroundImageUri } : {}),
      ...(clip.backgroundVideoUri !== undefined ? { backgroundVideoUri: clip.backgroundVideoUri } : {}),
      ...(hasBackgroundTransform ? {
        backgroundScale: backgroundTransform.scale, backgroundX: backgroundTransform.x, backgroundY: backgroundTransform.y,
      } : {}),
      ...(noiseReduction > 0 ? { noiseReduction } : {}),
      ...(colorMatrix ? { colorMatrix } : {}),
      ...(detail.sharpen || detail.vignette || detail.grain ? { detail } : {}),
    };
  });
  const durationMs = Math.round(totalDurationMs);
  const videoLayers = makeVideoLayerOptions(timeline.videoOverlays ?? [], durationMs);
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
    ...(clipAnimations.length ? { clipAnimations } : {}),
    ...(videoLayers.length ? { videoLayers } : {}),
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
    ...(timeline.fourEffectWindows?.length ? {
      fourEffectWindows: timeline.fourEffectWindows.map(({ start, end, strength }) => ({
        startMs: Math.round(start * 1000), endMs: Math.round(end * 1000), strength: strength / 100,
      })),
    } : {}),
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
      ...(timeline.musicFadeIn ? { musicFadeInMs: Math.round(timeline.musicFadeIn * 1000) } : {}),
      ...(timeline.musicFadeOut ? { musicFadeOutMs: Math.round(timeline.musicFadeOut * 1000) } : {}),
    }, false);
    return { uri: mixed.uri, durationSec: (mixed.durationMs || renderedDuration) / 1000, ...dimensions };
  } finally {
    await deleteEditorTemp(rendered.uri);
  }
}
