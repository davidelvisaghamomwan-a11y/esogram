/**
 * Live location sharing in Direct.
 *
 * Instagram lets a person share where they are for a limited time, and the
 * other person sees a card that says "Sharing Live Location". The device
 * position comes from `expo-location`, so the share is real: the card starts
 * from the current fix, then follows the sender while the thread is open.
 */
import * as Location from 'expo-location';

export type LiveFix = { latitude: number; longitude: number };

/** The lengths the share sheet offers, in minutes. */
export const LIVE_DURATIONS = [
  { minutes: 15, label: 'For 15 minutes' },
  { minutes: 60, label: 'For 1 hour' },
  { minutes: 480, label: 'For 8 hours' },
] as const;

export function liveUntil(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

/** The current position, or the reason it is not available. */
export async function currentFix(): Promise<{ fix?: LiveFix; denied?: boolean; failed?: boolean }> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return { denied: true };
  try {
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { fix: { latitude: position.coords.latitude, longitude: position.coords.longitude } };
  } catch {
    return { failed: true };
  }
}

/**
 * Follow the sender's position while a live share is active. Resolves to a
 * stop function; an empty stop runs when permission is not there.
 */
export async function watchFix(onFix: (fix: LiveFix) => void): Promise<() => void> {
  const permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted) return () => {};
  const subscription = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.Balanced, timeInterval: 15_000, distanceInterval: 25 },
    (position) => onFix({ latitude: position.coords.latitude, longitude: position.coords.longitude })
  );
  return () => subscription.remove();
}

/** The map link for a shared position. */
export function mapLink(latitude: number, longitude: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
}
