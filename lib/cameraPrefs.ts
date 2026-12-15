/**
 * Camera preferences are stored in the signed-in account, with a UID-scoped
 * offline cache. A new device opens in the same camera mode.
 */
import { loadAccountState, saveAccountState } from '@/lib/accountPersistence';
export type CameraDefaultMode = 'photo' | 'video';

export async function getDefaultMode(): Promise<CameraDefaultMode> {
  const result = await loadAccountState<CameraDefaultMode>('cameraDefaultMode', 'photo');
  return result.value === 'video' ? 'video' : 'photo';
}

export async function setDefaultMode(mode: CameraDefaultMode): Promise<void> {
  await saveAccountState('cameraDefaultMode', mode);
}
