/**
 * The remembered upload quality.
 *
 * Recommended Quality is the default; the choice a user makes is kept on the
 * device so the next upload starts where they left off.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_QUALITY, QUALITY_PRESETS, type QualityChoice } from './plan';

const STORAGE_KEY = 'esogram.media.quality';

function isChoice(value: string | null): value is QualityChoice {
  return value === 'data_saver' || value === 'recommended' || value === 'original';
}

export async function loadQualityChoice(): Promise<QualityChoice> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    return isChoice(stored) ? stored : DEFAULT_QUALITY;
  } catch {
    return DEFAULT_QUALITY;
  }
}

export async function saveQualityChoice(choice: QualityChoice): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // A device that cannot store the setting keeps the default.
  }
}

export { QUALITY_PRESETS };
export type { QualityChoice };
