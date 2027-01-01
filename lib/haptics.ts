/**
 * Light haptic helpers for the main actions: like, follow, post and tab change.
 *
 * Every call is fire-and-forget: a device without a vibration motor, the web
 * build or a denied permission must never throw or block the tap.
 */
import { Platform, Vibration } from 'react-native';
import * as Haptics from 'expo-haptics';

export type HapticKind = 'none' | 'light' | 'selection' | 'success';

function run(task: () => Promise<unknown>): void {
  try {
    void Promise.resolve(task()).catch(() => {});
  } catch {
    // Haptics are feedback only. Never let them stop an action.
  }
}

/** Small tap feedback: like, follow, post, capture. */
export function lightHaptic(): void {
  run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/** Tab change feedback. */
export function selectionHaptic(): void {
  run(() => Haptics.selectionAsync());
}

/** Positive confirmation feedback. */
export function successHaptic(): void {
  run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
}

/** Run the haptic named by a SmartPressable `haptic` prop. */
export function playHaptic(kind?: HapticKind): void {
  if (!kind || kind === 'none') return;
  if (kind === 'light') lightHaptic();
  else if (kind === 'selection') selectionHaptic();
  else successHaptic();
}

/**
 * Buzz the phone for `durationMs` (Android honours the length; iOS plays its own
 * short buzz). Uses the core Vibration API, so no native module is needed.
 * Silent no-op on web, on devices without a vibrator, or if the call throws.
 */
export function vibrateFor(durationMs: number): void {
  if (Platform.OS === 'web') return;
  try {
    Vibration.vibrate(durationMs);
  } catch {
    // No vibrator or haptics blocked: fail silently.
  }
}
