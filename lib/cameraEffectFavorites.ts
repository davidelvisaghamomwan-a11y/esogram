import AsyncStorage from '@react-native-async-storage/async-storage';
import { findReelEffect } from './reelEffects';

const KEY = '@esogram/camera-effect-favorites/v1';
let pending: Promise<unknown> = Promise.resolve();

function knownFavorites(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string =>
    typeof id === 'string' && id !== 'normal' && findReelEffect(id) !== null))];
}

async function readFavorites(): Promise<string[]> {
  const saved = await AsyncStorage.getItem(KEY);
  if (!saved) return [];
  try {
    return knownFavorites(JSON.parse(saved));
  } catch {
    return [];
  }
}

/** Reads wait for in-flight writes so reopening the sheet shows the last saved state. */
export async function getCameraEffectFavorites(): Promise<string[]> {
  await pending;
  return readFavorites();
}

/** Serialize read/modify/write operations, including operations from another sheet instance. */
export function toggleCameraEffectFavorite(id: string): Promise<string[]> {
  const operation = pending.catch(() => {}).then(async () => {
    if (id === 'normal' || !findReelEffect(id)) throw new Error('Choose an effect first.');
    const previous = await readFavorites();
    const next = previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id];
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
    return next;
  });
  pending = operation.catch(() => {});
  return operation;
}
