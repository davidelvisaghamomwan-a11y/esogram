/**
 * The remembered upload quality.
 *
 * Recommended Quality is the default; the choice a user makes is kept on the
 * signed-in account so the next upload starts where they left off.
 */
import { loadAccountState, saveAccountState } from '@/lib/accountPersistence';
import { DEFAULT_QUALITY, QUALITY_PRESETS, type QualityChoice } from './plan';

function isChoice(value: string | null): value is QualityChoice {
  return value === 'data_saver' || value === 'recommended' || value === 'original';
}

export async function loadQualityChoice(): Promise<QualityChoice> {
  const result = await loadAccountState<QualityChoice>('mediaQuality', DEFAULT_QUALITY);
  return isChoice(result.value) ? result.value : DEFAULT_QUALITY;
}

export async function saveQualityChoice(choice: QualityChoice): Promise<void> {
  await saveAccountState('mediaQuality', choice);
}

export { QUALITY_PRESETS };
export type { QualityChoice };
