import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export type AudioMixOptions = {
  /** Offset into the selected music file, in milliseconds. */
  musicStartMs: number;
  musicDucking?: { startMs: number; endMs: number; gain: number };
  musicDelayMs?: number;
  /** Music clip length, in milliseconds. */
  musicDurationMs: number;
  /** Repeat the selected audio range to fill the visual track. */
  loopMusic?: boolean;
  /** Duration of the already-edited video, in milliseconds. */
  videoDurationMs: number;
  /** Render a still image as the visual track (Android). */
  sourceIsPhoto?: boolean;
  /** Original video audio level, normalized to 0..1. */
  videoVolume: number;
  /** Added soundtrack level, normalized to 0..1. */
  musicVolume: number;
};

export type AudioMixResult = {
  uri: string;
  durationMs: number;
};

export type VideoDetailOptions = {
  sharpen: number;
  vignette: number;
  grain?: number;
};

export type VideoExportSegment = {
  startMs: number;
  endMs: number;
  still?: boolean;
  sourceUri?: string;
  /** Column-major RGBA matrix for this segment. */
  colorMatrix?: number[];
  detail?: VideoDetailOptions;
};

export type VideoExportOverlayFrame = {
  imageUri: string;
  startMs: number;
  endMs: number;
};

export type VideoExportOverlay = {
  imageUri: string;
  startMs: number;
  endMs: number;
  /** Swap between these images inside one overlay instead of drawing many overlays. */
  frames?: VideoExportOverlayFrame[];
  opacity?: number;
  /** Fade the overlay in over this many ms from its start. */
  fadeInMs?: number;
  /** Fade the overlay out over this many ms before its end. */
  fadeOutMs?: number;
  pulsePeriodMs?: number;
};

export type VideoExportOptions = {
  segments: VideoExportSegment[];
  overlays?: VideoExportOverlay[];
};

export type TimelineExportOptions = {
  /** Column-major RGBA matrix applied before timeline overlays. */
  colorMatrix?: number[];
  detail?: { sharpen: number; vignette: number };
  segments: (VideoExportSegment & { sourceUri: string })[];
  overlays: VideoExportOverlay[];
  speed: number;
  width: number;
  height: number;
  maxFrameRate: number;
  cameraVolume: number;
  /** Zoom inside the output frame, 1 or more. The frame is always cropped, never stretched. */
  videoScale?: number;
  /** Video offset inside the frame, as a share of the frame size. */
  videoOffsetX?: number;
  videoOffsetY?: number;
  /** Output timeline times (ms) where a punch-zoom transition peaks. */
  punchZoomCentersMs?: number[];
  /** Full width of each punch-zoom window in ms. */
  punchZoomDurationMs?: number;
  magicZoomCentersMs?: number[];
  magicZoomStrength?: number;
  magicDriftStrength?: number;
};

type NativeAudioMixer = {
  reserveReelHeadPrefetch?(): string;
  cancelReelHeadPrefetch?(id: string): void;
  cacheReelHead?(id: string, url: string, headBytes: number, headers: Record<string, string>): Promise<void>;
  hasAudioTrack?(videoUri: string): Promise<boolean>;
  supportsMusicDucking?(): boolean;
  mix(videoUri: string, musicUri: string, options: AudioMixOptions): Promise<AudioMixResult>;
  exportVideo(videoUri: string, options: VideoExportOptions): Promise<AudioMixResult>;
  supportsVideoAdjustments?(): boolean;
  supportsVideoDetailAdjustments?(): boolean;
  exportTimeline?(options: TimelineExportOptions): Promise<AudioMixResult>;
};

/**
 * Optional on purpose: an app build that does not include this native module
 * (Expo Go, web, or an older installed build) must still open. Only mixing a
 * soundtrack or exporting an edited video needs the native module, and that
 * throws a clear error below.
 */
const NativeMixer = requireOptionalNativeModule<NativeAudioMixer>('EsogramAudioMixer');

/** Android only: warm expo-video's own cache without creating a player. */
export async function prefetchNativeReelHead(
  url: string, bytes: number, headers: Record<string, string>, signal: AbortSignal,
): Promise<boolean> {
  if (Platform.OS !== 'android' || !NativeMixer?.reserveReelHeadPrefetch ||
      !NativeMixer.cacheReelHead || !NativeMixer.cancelReelHeadPrefetch) return false;
  if (signal.aborted) return true;
  const id = NativeMixer.reserveReelHeadPrefetch();
  const cancel = () => NativeMixer.cancelReelHeadPrefetch?.(id);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    if (signal.aborted) cancel();
    else await NativeMixer.cacheReelHead(id, url, bytes, headers);
    return true;
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }
}

/** null means the platform could not inspect the clip. */
export async function probeVideoAudio(uri: string): Promise<boolean | null> {
  if (Platform.OS !== 'web') {
    try { return await NativeMixer?.hasAudioTrack?.(uri) ?? null; } catch { return null; }
  }
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const video = document.createElement('video') as HTMLVideoElement & {
      audioTracks?: { length: number };
      mozHasAudio?: boolean;
      captureStream?: () => MediaStream;
    };
    const finish = (result: boolean | null) => {
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), 5000);
    video.onerror = () => finish(null);
    video.onloadedmetadata = () => {
      try {
        if (video.audioTracks) return finish(video.audioTracks.length > 0);
        if (typeof video.mozHasAudio === 'boolean') return finish(video.mozHasAudio);
        const stream = video.captureStream?.();
        if (!stream) return finish(null);
        const hasAudio = stream.getAudioTracks().length > 0;
        for (const track of stream.getTracks()) track.stop();
        finish(hasAudio);
      } catch { finish(null); }
    };
    video.preload = 'metadata';
    video.src = uri;
  });
}

export function isTimelineExportAvailable(): boolean {
  return typeof NativeMixer?.exportTimeline === 'function';
}

export function supportsVideoAdjustments(): boolean {
  return NativeMixer?.supportsVideoAdjustments?.() === true;
}

export function supportsVideoDetailAdjustments(): boolean {
  return NativeMixer?.supportsVideoDetailAdjustments?.() === true;
}

export function isAudioMixerAvailable(): boolean {
  return NativeMixer != null;
}

export default {
  async mix(
    videoUri: string,
    musicUri: string,
    options: AudioMixOptions,
  ): Promise<AudioMixResult> {
    if (!NativeMixer) {
      throw new Error(
        'Soundtrack mixing needs the latest Esogram app build. Update the app and try again.',
      );
    }
    if (options.sourceIsPhoto && Platform.OS !== 'android') {
      throw new Error('Saving a photo with music as a video is available in the Android app.');
    }
    if (options.musicDucking && !NativeMixer.supportsMusicDucking?.()) {
      throw new Error('Update the native app to export music ducking.');
    }
    return NativeMixer.mix(videoUri, musicUri, options);
  },
  async exportTimeline(options: TimelineExportOptions): Promise<AudioMixResult> {
    if (!NativeMixer?.exportTimeline) {
      throw new Error('Timeline export needs a new Esogram Android app build.');
    }
    if ((options.colorMatrix || options.segments.some((segment) => segment.colorMatrix)) && !supportsVideoAdjustments()) {
      throw new Error('Exporting video adjustments needs a new Esogram Android app build.');
    }
    if ((options.detail || options.segments.some((segment) => segment.detail)) && !supportsVideoDetailAdjustments()) {
      throw new Error('Exporting Sharpen, Vignette or Grain needs the latest Esogram Android app.');
    }
    return NativeMixer.exportTimeline(options);
  },
  async exportVideo(
    videoUri: string,
    options: VideoExportOptions,
  ): Promise<AudioMixResult> {
    if (!NativeMixer || typeof NativeMixer.exportVideo !== 'function') {
      throw new Error(
        'Video export needs the latest Esogram app build. Update the app and try again.',
      );
    }
    return NativeMixer.exportVideo(videoUri, options);
  },
} satisfies NativeAudioMixer;
