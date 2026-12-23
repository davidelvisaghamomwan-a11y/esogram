/**
 * In-feed Profile Upgrade promo card state.
 *
 * The card is shown at most once per feed session after the user has scrolled
 * well into the feed. Dismissing it hides it for a seven-day cooldown stored in
 * AsyncStorage under `upgrade_card_dismissed_at`.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const UPGRADE_CARD_DISMISSED_KEY = 'upgrade_card_dismissed_at';
export const UPGRADE_CARD_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
/** Insert the card after ten feed rows, never at the top. */
export const UPGRADE_CARD_INDEX = 10;

export async function readUpgradeCardDismissedAt(): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(UPGRADE_CARD_DISMISSED_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export async function dismissUpgradeCard(now = Date.now()): Promise<void> {
  await AsyncStorage.setItem(UPGRADE_CARD_DISMISSED_KEY, String(now));
}

/** True while a saved dismissal is still inside the seven-day cooldown. */
export function isUpgradeCardCoolingDown(
  dismissedAt: number | null | undefined,
  now = Date.now()
): boolean {
  if (dismissedAt === undefined) return true;
  if (dismissedAt === null) return false;
  if (!Number.isFinite(dismissedAt) || dismissedAt <= 0) return false;
  return now - dismissedAt < UPGRADE_CARD_COOLDOWN_MS;
}

/** Only non-verified users see the card, and only when state is ready. */
export function canShowUpgradeCard(input: {
  verifiedStatusReady: boolean;
  isVerified: boolean;
  hasActiveSubscription: boolean;
  dismissedAt: number | null | undefined;
  now?: number;
}): boolean {
  if (!input.verifiedStatusReady) return false;
  if (input.isVerified || input.hasActiveSubscription) return false;
  if (isUpgradeCardCoolingDown(input.dismissedAt, input.now)) return false;
  return true;
}
