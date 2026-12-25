import type { AVPlaybackStatus } from 'expo-av';

/** Pause the current player and return its source position, if it is still current. */
export async function pauseForSplit(
  pause: () => Promise<AVPlaybackStatus>,
  isCurrent: () => boolean,
  timeoutMs = 1500,
): Promise<number | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const status = await Promise.race([
      pause(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Pause timed out')), timeoutMs); }),
    ]);
    return isCurrent() && status.isLoaded && Number.isFinite(status.positionMillis)
      ? status.positionMillis / 1000 : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
