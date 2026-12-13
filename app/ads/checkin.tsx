/**
 * Daily Check-in — /ads/checkin
 *
 * Deep links: esogram://ads/checkin and https://esogram.app/ads/checkin
 *
 * The streak page: seven day cards, the fire at the top, the bonus card and one
 * claim button. It opens once a day by itself (`components/earn/DailyCheckInPrompt`)
 * and from Earn Free Coins on the Buy Coins page.
 *
 * The rules live in `store/earnStore.ts`: a claim on the next day adds a day, a
 * missed day starts again at Day 1, Day 7 is a mystery gift, and the coins land
 * in the gift wallet. This screen only draws the seven cards and the result.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Confetti } from '@/components/verified/Confetti';
import { Notice, useNotice } from '@/components/profile/ui';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import {
  CHECK_IN_DAYS,
  coinsForDay,
  currentStreak,
  hoursUntilTomorrow,
  isClaimedToday,
  todayStreakDay,
  useEarnStore,
  type CheckInResult,
} from '@/store/earnStore';
import { goBack } from '@/utils/navigation';

type DayStatus = 'claimed' | 'today' | 'locked';

export default function DailyCheckInScreen() {
  const theme = useTheme();
  const layout = useLayout();
  const { notice, show } = useNotice();

  const streakCount = useEarnStore((state) => state.streakCount);
  const lastCheckInDay = useEarnStore((state) => state.lastCheckInDay);
  const claimCheckIn = useEarnStore((state) => state.claimCheckIn);

  const [burst, setBurst] = useState(false);
  const [result, setResult] = useState<CheckInResult | null>(null);
  const [popVisible, setPopVisible] = useState(false);
  const pop = useRef(new Animated.Value(0)).current;

  const claimedToday = isClaimedToday(lastCheckInDay);
  const todayDay = todayStreakDay(streakCount, lastCheckInDay);
  const rewardCoins = coinsForDay(todayDay);
  const hoursLeft = hoursUntilTomorrow();
  const streak = currentStreak(streakCount, lastCheckInDay);

  const gridWidth = Math.min(layout.width, layout.contentMax) - layout.gutter * 2;
  const cardWidth = Math.floor((gridWidth - 8 * 3) / 4);

  // The confetti and the coin run once per claim, then clear.
  useEffect(() => {
    if (!burst) return;
    const timer = setTimeout(() => setBurst(false), 1800);
    return () => clearTimeout(timer);
  }, [burst]);

  useEffect(() => {
    if (!popVisible) return;
    Animated.sequence([
      Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 12, bounciness: 10 }),
      Animated.delay(700),
      Animated.timing(pop, { toValue: 0, duration: 320, useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (finished) setPopVisible(false);
    });
  }, [pop, popVisible]);

  const onClaim = () => {
    const claim = claimCheckIn();
    if (!claim.claimed) {
      show('Already claimed today');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setResult(claim);
    setBurst(true);
    pop.setValue(0);
    setPopVisible(true);
    show(
      claim.mystery
        ? claim.mystery.kind === 'rose'
          ? 'Mystery gift: a free Rose'
          : `Mystery gift: ${claim.mystery.coins} coins added`
        : `+${claim.coins} coins added`
    );
  };

  const statusOf = (day: number): DayStatus => {
    if (claimedToday) return day <= streak ? 'claimed' : 'locked';
    if (day < todayDay) return 'claimed';
    if (day === todayDay) return 'today';
    return 'locked';
  };

  const claimLabel = claimedToday
    ? `Claimed · come back in ${hoursLeft}h`
    : todayDay === CHECK_IN_DAYS
      ? 'Claim Mystery Gift'
      : `Claim ${rewardCoins} Coins`;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/ads/watch')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          Daily Check-in
        </Text>
        <View style={styles.iconButton} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingHorizontal: layout.gutter, paddingBottom: layout.safeBottom + 32 },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* The orange card */}
        <View style={[styles.hero, { backgroundColor: theme.checkInOrange }]}>
          {/* No gradient package: a wide amber glow reads as a soft gradient. */}
          <View
            style={[styles.heroGlow, { backgroundColor: theme.checkInAmber }]}
            pointerEvents="none"
          />

          <View style={styles.heroTop}>
            <Text style={styles.heroFlame}>🔥</Text>
            <View style={styles.heroTopText}>
              <Text style={[styles.heroTitle, { color: theme.checkInOnOrange }]}>Daily Check-in</Text>
              <Text style={[styles.heroSub, { color: theme.checkInOnOrange }]}>
                Keep your streak alive · {streak} day streak
              </Text>
            </View>
            <View style={[styles.streakPill, { backgroundColor: theme.checkInAmber }]}>
              <Text style={styles.pillFlame}>🔥</Text>
              <Text style={[styles.pillCount, { color: theme.checkInOnOrange }]}>{streak}</Text>
            </View>
          </View>

          <Text style={[styles.heroBig, { color: theme.checkInOnOrange }]}>Daily Rewards</Text>
          <Text style={[styles.heroText, { color: theme.checkInOnOrange }]}>
            Log in daily to claim coins and rewards!
          </Text>
        </View>

        {/* Seven days */}
        <View style={[styles.grid, { width: gridWidth }]}>
          {Array.from({ length: CHECK_IN_DAYS }, (_, index) => index + 1).map((day) => (
            <DayCard key={day} day={day} status={statusOf(day)} width={cardWidth} />
          ))}
        </View>

        {/* Bonus and the claim button */}
        <View style={[styles.bonus, { backgroundColor: theme.surface }]}>
          <Text style={[styles.bonusTitle, { color: theme.text }]}>Daily Streak Bonus</Text>
          <Text style={[styles.bonusText, { color: theme.textMuted }]}>
            Claim for 7 days to unlock the mystery gift!
          </Text>
          <Text style={[styles.bonusText, { color: theme.textMuted }]}>
            Rewards are added to your account instantly
          </Text>

          <Pressable
            onPress={onClaim}
            disabled={claimedToday}
            accessibilityRole="button"
            accessibilityState={{ disabled: claimedToday }}
            accessibilityLabel={claimLabel}
            style={[
              styles.claim,
              { backgroundColor: claimedToday ? theme.border : theme.checkInOrange },
            ]}>
            {claimedToday ? null : (
              <View style={[styles.claimRight, { backgroundColor: theme.aiGradientEnd }]} pointerEvents="none" />
            )}
            <Text
              style={[
                styles.claimText,
                {
                  color: claimedToday ? theme.textMuted : theme.onAccent,
                  fontSize: claimedToday ? 16 : 20,
                },
              ]}>
              {claimLabel}
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.footNote, { color: theme.textMuted }]}>
          {claimedToday
            ? `Today is Day ${todayDay}. A new day is ready in ${hoursLeft} hours.`
            : `A missed day starts the streak again at Day 1.`}
        </Text>
      </ScrollView>

      <Confetti visible={burst} />

      {popVisible ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.pop,
            {
              opacity: pop,
              transform: [
                { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
              ],
            },
          ]}>
          <View style={[styles.popCard, { backgroundColor: theme.elevated }]}>
            <Text style={styles.popEmoji}>
              {result?.mystery ? (result.mystery.kind === 'rose' ? '🌹' : '🎁') : '🪙'}
            </Text>
            <Text style={[styles.popText, { color: theme.text }]}>
              {result?.mystery
                ? result.mystery.kind === 'rose'
                  ? 'Free Rose added'
                  : `+${result.mystery.coins} coins added`
                : `+${result?.coins ?? 0} coins added`}
            </Text>
          </View>
        </Animated.View>
      ) : null}

      <Notice message={notice} />
    </SafeAreaView>
  );
}

function DayCard({ day, status, width }: { day: number; status: DayStatus; width: number }) {
  const theme = useTheme();
  const mystery = day === CHECK_IN_DAYS;
  const onClaim = status === 'claimed';

  return (
    <View
      style={[
        styles.dayCard,
        {
          width,
          backgroundColor: theme.background,
          borderColor: status === 'today' ? theme.earnCalendar : theme.border,
          borderWidth: status === 'today' ? 2 : StyleSheet.hairlineWidth,
        },
      ]}
      accessibilityLabel={`Day ${day}, ${mystery ? 'Mystery Gift' : `${coinsForDay(day)} coins`}, ${status}`}>
      <View style={styles.dayTop}>
        {onClaim ? (
          <View style={[styles.badge, { backgroundColor: theme.checkInGreen }]}>
            <Ionicons name="checkmark" size={16} color={theme.checkInGreenText} />
          </View>
        ) : status === 'today' ? (
          <Text style={styles.flame}>🔥</Text>
        ) : (
          <View style={[styles.badge, styles.lockedBadge, { borderColor: theme.border }]} />
        )}
        <Text
          style={[
            styles.dayLabel,
            { color: status === 'today' ? theme.earnCalendar : theme.text },
          ]}
          numberOfLines={1}>
          Day {day}
        </Text>
        {status === 'today' ? (
          <Text style={[styles.todayTag, { color: theme.earnCalendar }]} numberOfLines={1}>
            Today
          </Text>
        ) : null}
      </View>

      <View
        style={[
          styles.dayBottom,
          {
            backgroundColor: onClaim
              ? theme.checkInGreen
              : status === 'today'
                ? theme.checkInOrangeSoft
                : theme.surface,
          },
        ]}>
        <Text style={mystery ? styles.giftEmoji : styles.coinEmoji}>{mystery ? '🎁' : '🪙'}</Text>
        <View style={styles.valueRow}>
          {onClaim ? (
            <Ionicons name="checkmark" size={12} color={theme.checkInGreenText} />
          ) : status === 'locked' && !mystery ? (
            <Ionicons name="lock-closed" size={11} color={theme.textMuted} />
          ) : null}
          <Text
            style={[
              mystery ? styles.mysteryText : styles.valueText,
              {
                color: onClaim
                  ? theme.checkInGreenText
                  : status === 'today'
                    ? theme.checkInOnOrange
                    : theme.textMuted,
              },
            ]}
            numberOfLines={2}>
            {mystery ? 'Mystery Gift' : `${coinsForDay(day)} coins`}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 24, fontWeight: '700' },

  body: { paddingTop: 14, gap: 14, width: '100%', maxWidth: 600, alignSelf: 'center' },

  hero: { borderRadius: 20, padding: 16, overflow: 'hidden', gap: 6 },
  heroGlow: {
    position: 'absolute',
    right: -70,
    top: -60,
    width: 260,
    height: 260,
    borderRadius: 130,
    opacity: 0.75,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroFlame: { fontSize: 34 },
  heroTopText: { flex: 1, minWidth: 0 },
  heroTitle: { fontSize: 24, fontWeight: '700' },
  heroSub: { fontSize: 14, marginTop: 2 },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pillFlame: { fontSize: 14 },
  pillCount: { fontSize: 16, fontWeight: '700' },
  heroBig: { fontSize: 28, fontWeight: '700', marginTop: 6 },
  heroText: { fontSize: 15 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dayCard: {
    borderRadius: 14,
    overflow: 'hidden',
    minHeight: 148,
  },
  dayTop: { alignItems: 'center', gap: 6, paddingTop: 10, paddingBottom: 8, paddingHorizontal: 4 },
  badge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedBadge: { borderWidth: 2, backgroundColor: 'transparent' },
  flame: { fontSize: 24 },
  dayLabel: { fontSize: 16, fontWeight: '700' },
  todayTag: { fontSize: 13, fontWeight: '700' },
  dayBottom: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  coinEmoji: { fontSize: 26 },
  giftEmoji: { fontSize: 26 },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  valueText: { fontSize: 15, fontWeight: '700' },
  mysteryText: { fontSize: 11, fontWeight: '700', textAlign: 'center' },

  bonus: { borderRadius: 18, padding: 16, gap: 6, alignItems: 'center' },
  bonusTitle: { fontSize: 20, fontWeight: '700' },
  bonusText: { fontSize: 14, textAlign: 'center', lineHeight: 19 },
  claim: {
    marginTop: 10,
    width: '100%',
    minHeight: 54,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 14,
  },
  claimRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: '55%',
  },
  claimText: { fontWeight: '700', textAlign: 'center' },

  footNote: { fontSize: 12, textAlign: 'center' },

  pop: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  popCard: {
    alignItems: 'center',
    gap: 6,
    borderRadius: 20,
    paddingHorizontal: 24,
    paddingVertical: 20,
  },
  popEmoji: { fontSize: 56 },
  popText: { fontSize: 18, fontWeight: '700' },
});
