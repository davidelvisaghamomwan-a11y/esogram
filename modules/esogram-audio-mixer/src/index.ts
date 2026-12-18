import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export type AudioMixOptions = {
  musicStartMs: number;
  musicDurationMs: number;
  videoDurationMs: number;
  sourceIsPhoto?: boolean;
  videoVolume: number;
  musicVolume: number;
};

export type AudioMixResult = { uri: string; durationMs: number };
export type VideoExportSegment = { startMs: number; endMs: number; speed?: number };
export type VideoOverlayKeyframe = { timeMs: number; x?: number; y?: number; scale?: number; rotation?: number; opacity?: number; easing?: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' };
export type VideoExportOverlay = {
  imageUri: string; startMs: number; endMs: number; opacity?: number;
  x?: number; y?: number; width?: number; height?: number; scale?: number; rotation?: number; keyframes?: VideoOverlayKeyframe[];
};
export type VideoExportTransition = { atMs: number; durationMs: number; style: 'fade-black' };
export type VideoExportAudioTrack = {
  id: string;
  uri: string;
  startAtMs: number;
  sourceStartMs: number;
  sourceEndMs: number;
  volume: number;
};

export type VideoExportOptions = {
  segments: VideoExportSegment[];
  overlays?: VideoExportOverlay[];
  muted?: boolean;
  audioTracks?: VideoExportAudioTrack[];
  transitions?: VideoExportTransition[];
  /** Legacy single-track fields retained for older callers. */
  musicUri?: string;
  musicStartMs?: number;
  musicDurationMs?: number;
  musicVolume?: number;
};

type NativeAudioMixer = {
  mix(videoUri: string, musicUri: string, options: AudioMixOptions): Promise<AudioMixResult>;
  exportVideo(videoUri: string, options: VideoExportOptions): Promise<AudioMixResult>;
};

const NativeMixer = requireOptionalNativeModule<NativeAudioMixer>('EsogramAudioMixer');

export function isAudioMixerAvailable(): boolean { return NativeMixer != null; }

export default {
  async mix(videoUri: string, musicUri: string, options: AudioMixOptions): Promise<AudioMixResult> {
    if (!NativeMixer) throw new Error('Soundtrack mixing needs the latest Esogram app build. Update the app and try again.');
    if (options.sourceIsPhoto && Platform.OS !== 'android') {
      throw new Error('Saving a photo with music as a video is available in the Android app.');
    }
    return NativeMixer.mix(videoUri, musicUri, options);
  },
  async exportVideo(videoUri: string, options: VideoExportOptions): Promise<AudioMixResult> {
    if (!NativeMixer || typeof NativeMixer.exportVideo !== 'function') {
      throw new Error('Video export needs the latest Esogram app build. Update the app and try again.');
    }
    return NativeMixer.exportVideo(videoUri, options);
  },
} satisfies NativeAudioMixer;
