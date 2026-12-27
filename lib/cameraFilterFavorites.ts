import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@esogram/camera-filter-favorites/v1';
let pending: Promise<unknown> = Promise.resolve();

async function readFavorites(): Promise<string[]> {
  const saved = await AsyncStorage.getItem(KEY);
  if (!saved) return [];
  try {
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? [...new Set(parsed.filter((id): id is string => typeof id === 'string'))] : [];
  } catch {
    return [];
  }
}

export async function getCameraFilterFavorites(): Promise<string[]> {
  await pending;
  return readFavorites();
}

/** Serialize read/modify/write so the camera filter sheet and the online tab agree. */
export function toggleCameraFilterFavorite(id: string): Promise<string[]> {
  const operation = pending.catch(() => {}).then(async () => {
    const previous = await readFavorites();
    const next = previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id];
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
    return next;
  });
  pending = operation.catch(() => {});
  return operation;
}
