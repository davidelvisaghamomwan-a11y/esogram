/**
 * Keeps active work alive while Esogram is in the background.
 *
 * Android uses one foreground service with the right type for each kind of
 * work (dataSync for uploads, mediaPlayback for audio, microphone/camera for
 * calls and live). iOS uses a background task for upload bootstrap and the
 * audio background mode for playback, calls and live audio.
 *
 * Calls are ref-counted per kind. The native side stays active until the last
 * caller releases it. Expo Go and web have no native module, so this becomes a
 * no-op there.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export type BackgroundWorkKind = 'upload' | 'playback' | 'call' | 'live';

type NativeBackgroundWork = {
  start(kind: string, title: string, body: string): void;
  stop(kind: string): void;
};

const DEFAULT_COPY: Record<BackgroundWorkKind, { title: string; body: string }> = {
  upload: { title: 'Uploading to Esogram', body: 'Your upload keeps going while you use other apps.' },
  playback: { title: 'Playing audio', body: 'Audio keeps playing while you use other apps.' },
  call: { title: 'Call in progress', body: 'Your call keeps running while you use other apps.' },
  live: { title: 'You are live', body: 'Your live broadcast keeps running while you use other apps.' },
};

const counts: Record<BackgroundWorkKind, number> = { upload: 0, playback: 0, call: 0, live: 0 };
let nativeModule: NativeBackgroundWork | null | undefined;

function getNative(): NativeBackgroundWork | null {
  if (nativeModule !== undefined) return nativeModule;
  if (Platform.OS === 'web') {
    nativeModule = null;
    return null;
  }
  try {
    nativeModule = requireOptionalNativeModule<NativeBackgroundWork>('EsogramBackground') ?? null;
  } catch {
    nativeModule = null;
  }
  return nativeModule;
}

/**
 * Starts keep-alive work and returns a release function. Calling the release
 * more than once is safe.
 */
export function startBackgroundWork(
  kind: BackgroundWorkKind,
  title?: string,
  body?: string
): () => void {
  const copy = DEFAULT_COPY[kind];
  counts[kind] += 1;
  if (counts[kind] === 1) {
    try {
      getNative()?.start(kind, title ?? copy.title, body ?? copy.body);
    } catch {
      // Keep-alive is best effort; the work itself still runs.
    }
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    counts[kind] = Math.max(0, counts[kind] - 1);
    if (counts[kind] === 0) {
      try {
        getNative()?.stop(kind);
      } catch {
        // Nothing to stop when the native module is missing.
      }
    }
  };
}

/** Runs an async task while holding background work for its whole duration. */
export async function withBackgroundWork<T>(
  kind: BackgroundWorkKind,
  task: () => Promise<T>,
  title?: string,
  body?: string
): Promise<T> {
  const release = startBackgroundWork(kind, title, body);
  try {
    return await task();
  } finally {
    release();
  }
}
