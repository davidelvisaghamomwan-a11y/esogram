import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export type AudioMixOptions = {
  /** Offset into the selected music file, in milliseconds. */
  musicStartMs: number;
  /** Music clip length, in milliseconds. */
  musicDurationMs: number;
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

export type VideoExportSegment = {
  startMs: number;
  endMs: number;
};

export type VideoExportOverlay = {
  imageUri: string;
  startMs: number;
  endMs: number;
  opacity?: number;
  /** Fade the overlay in over this many ms from its start. */
  fadeInMs?: number;
  /** Fade the overlay out over this many ms before its end. */
  fadeOutMs?: number;
};

export type VideoExportOptions = {
  segments: VideoExportSegment[];
  overlays?: VideoExportOverlay[];
};

export type TimelineExportOptions = {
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
};

type NativeAudioMixer = {
  mix(videoUri: string, musicUri: string, options: AudioMixOptions): Promise<AudioMixResult>;
  exportVideo(videoUri: string, options: VideoExportOptions): Promise<AudioMixResult>;
  exportTimeline?(options: TimelineExportOptions): Promise<AudioMixResult>;
};

/**
 * Optional on purpose: an app build that does not include this native module
 * (Expo Go, web, or an older installed build) must still open. Only mixing a
 * soundtrack or exporting an edited video needs the native module, and that
 * throws a clear error below.
 */
const NativeMixer = requireOptionalNativeModule<NativeAudioMixer>('EsogramAudioMixer');

export function isTimelineExportAvailable(): boolean {
  return typeof NativeMixer?.exportTimeline === 'function';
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
    return NativeMixer.mix(videoUri, musicUri, options);
  },
  async exportTimeline(options: TimelineExportOptions): Promise<AudioMixResult> {
    if (!NativeMixer?.exportTimeline) {
      throw new Error('Timeline export needs a new Esogram Android app build.');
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
