import type { MediaAsset } from '../types/create';

/** Camera zoom is normalized to the range accepted by Expo Camera. */
export function cameraZoom(start: number, displacement: number, range: number): number {
  if (![start, displacement, range].every(Number.isFinite) || range <= 0) return Math.max(0, Math.min(1, start || 0));
  return Math.max(0, Math.min(1, start + displacement / range));
}

/** Recording limit applies across all clips, measured in source seconds. */
export function remainingCameraSeconds(clips: Pick<MediaAsset, 'duration' | 'trim'>[], limit: number): number {
  return Math.max(0, limit - clips.reduce((sum, item) => sum + Math.max(0, item.trim ? item.trim.end - item.trim.start : Number(item.duration) || 0), 0));
}

/** Prefer the file's measured length; wall time includes camera finalization. */
export async function recordedVideoDuration(uri: string, fallback: number): Promise<number> {
  try {
    const { getVideoMetaData } = await import('react-native-compressor');
    const info = await getVideoMetaData(uri);
    if (Number.isFinite(info.duration) && info.duration > 0) return info.duration;
  } catch {
    // The native probe is unavailable on some devices.
  }
  return fallback;
}
