import { requireOptionalNativeModule } from 'expo-modules-core';

export type NativeThemeMode = 'light' | 'dark';

type NativeThemeStore = {
  setTheme(mode: string): void;
  getTheme(): string;
  resumeProbeArm?: () => void;
  resumeProbeDisarm?: () => void;
  resumeProbeStack?: () => string;
};

const NativeTheme = requireOptionalNativeModule<NativeThemeStore>('EsogramTheme');

/**
 * Mirrors the saved account theme into native storage. The Android launch
 * window and the iOS root view read this value before React renders.
 */
export function setNativeThemeMode(mode: NativeThemeMode): void {
  try {
    NativeTheme?.setTheme(mode);
  } catch {
    // Expo Go, web and older builds do not include the native module.
  }
}

export function getNativeThemeMode(): NativeThemeMode {
  try {
    return NativeTheme?.getTheme() === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** Temporary resume probe: watch slow main-thread messages while backgrounded. */
export function armResumeProbe(): void {
  try {
    NativeTheme?.resumeProbeArm?.();
  } catch {
    // No native probe in older builds.
  }
}

/** Temporary resume probe: stop watching main-thread messages. */
export function disarmResumeProbe(): void {
  try {
    NativeTheme?.resumeProbeDisarm?.();
  } catch {
    // No native probe in older builds.
  }
}

/** Temporary resume probe: main-thread stack summary for the last resume. */
export function readResumeStack(): string {
  try {
    return NativeTheme?.resumeProbeStack?.() ?? 'hot=none';
  } catch {
    return 'hot=none';
  }
}
