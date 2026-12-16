import { requireOptionalNativeModule } from 'expo-modules-core';

export type AudioMixOptions = {
  /** Offset into the selected music file, in milliseconds. */
  musicStartMs: number;
  /** Music clip length, in milliseconds. */
  musicDurationMs: number;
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

/**
 * Optional on purpose: an app build that does not include this native module
 * (Expo Go, web, or an older installed build) must still open. Only mixing a
 * soundtrack needs the native module, and that throws a clear error below.
 */
const NativeMixer = requireOptionalNativeModule<NativeAudioMixer>('EsogramAudioMixer');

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
    return NativeMixer.mix(videoUri, musicUri, options);
  },
} satisfies NativeAudioMixer;
