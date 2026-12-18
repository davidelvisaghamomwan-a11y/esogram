export const SYNC_INTERVAL_MINUTES = 15;
export const CACHE_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
export const CACHE_MAX_BYTES = 200_000_000;
export const SNAPSHOT_MAX_BYTES = 1_000_000;
export type BackgroundSyncMode = 'wifi' | 'data' | 'off';

export function syncAllowance(
  mode: BackgroundSyncMode,
  network: { type: string; isConnected: boolean | null; isInternetReachable: boolean | null; details?: { isConnectionExpensive?: boolean } | null },
  battery: { batteryLevel: number; lowPowerMode: boolean },
  charging: boolean,
) {
  if (mode === 'off' || network.isConnected !== true || network.isInternetReachable === false ||
    (!charging && (battery.lowPowerMode || (battery.batteryLevel >= 0 && battery.batteryLevel <= 0.2)))) return null;
  const wifi = ['wifi', 'ethernet'].includes(network.type) && network.details?.isConnectionExpensive !== true;
  if (!wifi && mode !== 'data') return null;
  // Use actual file sizes. The API doesn't supply a lower bitrate on demand.
  return { videoBytes: wifi ? (charging ? 24_000_000 : 6_000_000) : 1_000_000, imageBytes: wifi ? 3_000_000 : 1_000_000 };
}

export function usableAge(savedAt: number, now = Date.now()) {
  return Number.isFinite(savedAt) && savedAt <= now && now - savedAt <= CACHE_MAX_AGE_MS;
}
