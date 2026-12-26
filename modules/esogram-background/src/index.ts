import { requireOptionalNativeModule } from 'expo-modules-core';

export type BackgroundWorkKind = 'upload' | 'playback' | 'call' | 'live';

type NativeBackgroundWork = {
  start(kind: string, title: string, body: string): void;
  stop(kind: string): void;
};

const NativeBackgroundWork = requireOptionalNativeModule<NativeBackgroundWork>('EsogramBackground');

/** Starts a native keep-alive (Android foreground service, iOS background task). */
export function startNativeBackgroundWork(kind: BackgroundWorkKind, title: string, body: string): void {
  try {
    NativeBackgroundWork?.start(kind, title, body);
  } catch {
    // Expo Go and web do not include the native module.
  }
}

export function stopNativeBackgroundWork(kind: BackgroundWorkKind): void {
  try {
    NativeBackgroundWork?.stop(kind);
  } catch {
    // Nothing to stop when the native module is missing.
  }
}
