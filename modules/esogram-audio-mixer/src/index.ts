import { requireNativeModule } from 'expo-modules-core';

export type AudioMixOptions = {
  /** Offset into the selected music file, in milliseconds. */
  musicStartMs: number;
  /** Music clip length, in milliseconds. */
  musicDurationMs: number;
  /** Start position of the music clip on the video timeline, in milliseconds. */
  timelineStartMs: number;
  /** Duration of the already-edited video, in milliseconds. */
  videoDurationMs: number;
  /** Original video audio level, normalized to 0..1. */
  videoVolume: number;
  /** Added soundtrack level, normalized to 0..1. */
  musicVolume: number;
};

export type AudioMixResult = {
  uri: string;
  durationMs: number;
};

type NativeAudioMixer = {
  mix(videoUri: string, musicUri: string, options: AudioMixOptions): Promise<AudioMixResult>;
};

export default requireNativeModule<NativeAudioMixer>('EsogramAudioMixer');
