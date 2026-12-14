/**
 * Camera preferences.
 *
 * The camera settings screen lets the user pick the mode the camera starts in
 * (PHOTO or VIDEO). The choice is kept on the phone, so the next launch opens
 * the same way. One key, one small object; a broken value falls back to Photo.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type CameraDefaultMode = 'photo' | 'video';

const STORAGE_KEY = 'esogram.cameraPrefs.v1';

export async function getDefaultMode(): Promise<CameraDefaultMode> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return 'photo';
    const data = JSON.parse(raw) as { defaultMode?: unknown };
    return data.defaultMode === 'video' ? 'video' : 'photo';
  } catch {
    return 'photo';
  }
}

export async function setDefaultMode(mode: CameraDefaultMode): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ defaultMode: mode }));
  } catch {
    // Storage is full or blocked: the camera still works for this session.
  }
}
