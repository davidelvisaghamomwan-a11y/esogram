/**
 * Light haptic helpers for the main actions: like, follow, post and tab change.
 *
 * Every call is fire-and-forget: a device without a vibration motor, the web
 * build or a denied permission must never throw or block the tap.
 */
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
