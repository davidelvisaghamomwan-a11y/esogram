/**
 * Persistent camera preferences shared by the Story camera and media picker.
 * Values are stored locally so camera choices survive app restarts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type CameraDefaultMode = 'photo' | 'video';
export type CameraTimer = 0 | 3 | 10;
export type CameraSpeed = 0.3 | 0.5 | 1 | 2 | 3;
export type CameraDuration = 15 | 60 | 180 | 600;

export type CameraPreferences = {
  defaultMode: CameraDefaultMode;
  grid: boolean;
  timer: CameraTimer;
  speed: CameraSpeed;
  duration: CameraDuration;
  beauty: boolean;
  portrait: boolean;
  dual: boolean;
  mirrorFrontCamera: boolean;
};

export const DEFAULT_CAMERA_PREFERENCES: CameraPreferences = {
  defaultMode: 'photo',
  grid: false,
  timer: 0,
  speed: 1,
  duration: 60,
  beauty: true,
  portrait: false,
  dual: false,
  mirrorFrontCamera: true,
};

const STORAGE_KEY = 'esogram.cameraPrefs.v2';

export async function getCameraPreferences(): Promise<CameraPreferences> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CAMERA_PREFERENCES;
    const data = JSON.parse(raw) as Partial<CameraPreferences>;
    return {
      defaultMode: data.defaultMode === 'video' ? 'video' : 'photo',
      grid: typeof data.grid === 'boolean' ? data.grid : DEFAULT_CAMERA_PREFERENCES.grid,
      timer: data.timer === 3 || data.timer === 10 ? data.timer : 0,
      speed: data.speed === 0.3 || data.speed === 0.5 || data.speed === 1 || data.speed === 2 || data.speed === 3 ? data.speed : DEFAULT_CAMERA_PREFERENCES.speed,
      duration: data.duration === 15 || data.duration === 60 || data.duration === 180 || data.duration === 600 ? data.duration : DEFAULT_CAMERA_PREFERENCES.duration,
      beauty: typeof data.beauty === 'boolean' ? data.beauty : DEFAULT_CAMERA_PREFERENCES.beauty,
      portrait: typeof data.portrait === 'boolean' ? data.portrait : DEFAULT_CAMERA_PREFERENCES.portrait,
      dual: typeof data.dual === 'boolean' ? data.dual : DEFAULT_CAMERA_PREFERENCES.dual,
      mirrorFrontCamera: typeof data.mirrorFrontCamera === 'boolean' ? data.mirrorFrontCamera : DEFAULT_CAMERA_PREFERENCES.mirrorFrontCamera,
    };
  } catch {
    return DEFAULT_CAMERA_PREFERENCES;
  }
}

export async function setCameraPreferences(patch: Partial<CameraPreferences>): Promise<void> {
  try {
    const current = await getCameraPreferences();
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...patch }));
  } catch {
    // Camera capture remains available if local storage is unavailable.
  }
}

export async function getDefaultMode(): Promise<CameraDefaultMode> {
  return (await getCameraPreferences()).defaultMode;
}

export async function setDefaultMode(mode: CameraDefaultMode): Promise<void> {
  await setCameraPreferences({ defaultMode: mode });
}
