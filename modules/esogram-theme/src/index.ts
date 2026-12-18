import { requireOptionalNativeModule } from 'expo-modules-core';

export type NativeThemeMode = 'light' | 'dark';

type NativeThemeStore = {
  setTheme(mode: string): void;
  getTheme(): string;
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
