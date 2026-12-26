/**
 * Shared audio session settings for background playback and calls.
 *
 * expo-audio defaults to stopping sound when the app leaves the foreground.
 * Turning on `shouldPlayInBackground` and the lock-screen controls lets the
 * native player keep its audio session and media notification alive.
 */
import { Platform } from 'react-native';

type AudioMode = {
  playsInSilentMode?: boolean;
  shouldPlayInBackground?: boolean;
  interruptionMode?: 'mixWithOthers' | 'duckOthers' | 'doNotMix';
  allowsRecording?: boolean;
  allowsBackgroundRecording?: boolean;
  shouldRouteThroughEarpiece?: boolean;
};

async function setMode(mode: AudioMode): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const audio = await import('expo-audio');
    await audio.setAudioModeAsync(mode);
  } catch {
    // Audio still plays while the app is open if the mode call fails.
  }
}

/** Music, voice notes and other playback that should survive backgrounding. */
export async function configureBackgroundAudio(): Promise<void> {
  await setMode({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: 'doNotMix',
    allowsRecording: false,
  });
}

/** Calls and live broadcasts need the microphone and background audio. */
export async function configureCallAudio(): Promise<void> {
  await setMode({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: 'doNotMix',
    allowsRecording: true,
  });
}

export type LockScreenMetadata = {
  title: string;
  artist?: string;
  artworkUrl?: string;
};

type LockScreenPlayer = {
  setActiveForLockScreen?: (
    active: boolean,
    metadata?: { title?: string; artist?: string; artworkUrl?: string },
    options?: Record<string, unknown>
  ) => void;
};

/** Shows (or clears) the system media controls for an expo-audio player. */
export function setLockScreenPlayback(
  player: unknown,
  active: boolean,
  metadata?: LockScreenMetadata
): void {
  if (Platform.OS === 'web') return;
  const target = player as LockScreenPlayer | null | undefined;
  if (!target?.setActiveForLockScreen) return;
  try {
    if (active) {
      target.setActiveForLockScreen(
        true,
        {
          title: metadata?.title ?? 'Esogram',
          artist: metadata?.artist ?? '',
          artworkUrl: metadata?.artworkUrl,
        },
        { showSeekBackward: false, showSeekForward: false }
      );
    } else {
      target.setActiveForLockScreen(false);
    }
  } catch {
    // Older or web players have no lock-screen controls.
  }
}
