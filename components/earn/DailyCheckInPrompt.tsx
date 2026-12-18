/**
 * The once-a-day "Daily Check-in" prompt.
 *
 * The app opens, and one time per day this card asks for the check-in. Claim
 * opens the check-in page; Not now closes the card for the day. A day that is
 * already claimed never shows it.
 *
 * It is mounted once in `app/_layout.tsx`, beside the interstitial host, so no
 * screen draws its own prompt.
 */
import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import {
  CHECK_IN_DAYS,
  coinsForDay,
  currentStreak,
  isClaimedToday,
  todayKey,
  todayStreakDay,
  useEarnStore,
} from '@/store/earnStore';
import { go } from '@/utils/navigation';

export function DailyCheckInPrompt() {
  const theme = useTheme();
  const streakCount = useEarnStore((state) => state.streakCount);
  const lastCheckInDay = useEarnStore((state) => state.lastCheckInDay);
  const promptDay = useEarnStore((state) => state.promptDay);
  const hydrated = useEarnStore((state) => state.hydrated);
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const claimedToday = isClaimedToday(lastCheckInDay);
  const streak = currentStreak(streakCount, lastCheckInDay);
  const todayDay = todayStreakDay(streakCount, lastCheckInDay);
  const rewardCoins = coinsForDay(todayDay);
  const day = todayDay;

  // The check-in page already asks for the same claim.
  const onCheckInPage = pathname.startsWith('/ads/checkin');

  useEffect(() => {
    // The website keeps rewards available from the rewards page, but must not
    // interrupt browsing with an automatic daily-check-in modal.
    if (Platform.OS === 'web') {
      setOpen(false);
      return;
    }
    // Never ask before the saved progress for this account has loaded. Without
    // this, a slow load lets the card open again on every app launch.
    if (!hydrated) return;
    if (onCheckInPage || claimedToday || promptDay === todayKey()) {
      setOpen(false);
      return;
    }
    // A short wait, so the feed is on screen before the card appears.
    const timer = setTimeout(() => {
      useEarnStore.getState().markPromptShown();
      setOpen(true);
    }, 1500);
    return () => clearTimeout(timer);
  }, [claimedToday, hydrated, onCheckInPage, promptDay]);

  const close = () => setOpen(false);

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close the check-in" />
        <View style={[styles.card, { backgroundColor: theme.background }]}>
          <Text style={styles.flame}>🔥</Text>
          <Text style={[styles.title, { color: theme.text }]}>Daily Check-in</Text>
          <Text style={[styles.text, { color: theme.textMuted }]}>
            {streak > 0
              ? `You are on a ${streak} day streak. Keep it alive!`
              : 'Start your streak and earn free coins every day.'}
          </Text>
          <View style={[styles.rewardPill, { backgroundColor: theme.checkInOrangeSoft }]}>
            <Text style={styles.coin}>🪙</Text>
            <Text style={[styles.rewardText, { color: theme.checkInOnOrange }]}>
              {day === CHECK_IN_DAYS ? 'Mystery Gift' : `Day ${day} · ${rewardCoins} coins`}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              close();
              go('/ads/checkin');
            }}
            style={[styles.primary, { backgroundColor: theme.earnCalendar }]}
            accessibilityRole="button"
            accessibilityLabel="Claim today">
            <Text style={[styles.primaryText, { color: theme.onAccent }]}>
              {day === CHECK_IN_DAYS ? 'Claim Mystery Gift' : `Claim ${rewardCoins} Coins`}
            </Text>
          </Pressable>
          <Pressable
            onPress={close}
            style={styles.secondary}
            accessibilityRole="button"
            accessibilityLabel="Not now">
            <Text style={[styles.secondaryText, { color: theme.textMuted }]}>Not now</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0, 0, 0, 0.45)' },
  card: { width: '100%', maxWidth: 340, borderRadius: 20, padding: 20, alignItems: 'center', gap: 8 },
  flame: { fontSize: 44 },
  title: { fontSize: 22, fontWeight: '700' },
  text: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  rewardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 4,
  },
  coin: { fontSize: 16 },
  rewardText: { fontSize: 15, fontWeight: '700' },
  primary: {
    width: '100%',
    minHeight: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  primaryText: { fontSize: 17, fontWeight: '700' },
  secondary: { minHeight: 44, minWidth: 100, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 15, fontWeight: '500' },
});
