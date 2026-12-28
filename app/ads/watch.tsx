/**
 * Watch Ads to Earn Free Gifts — /ads/watch
 *
 * Deep links: esogram://ads/watch and https://esogram.app/ads/watch
 *
 * The free way to get coins: a 15 second ad pays 10 coins, and three small tasks
 * pay a few more. The page opens from "Earn Free Coins" under the coin packs and
 * from the "Not enough coins" note in the gift sheets.
 *
 * The reward is granted only when the full ad played (15 of 15 seconds), never
 * on the button tap. A native build hands that moment to Google's
 * `EARNED_REWARD` event; without the native SDK the same clock runs here, so the
 * page is usable in Expo Go and on web.
 *
 * Coins go to the gift wallet, so the number at the top is the balance a gift
 * spends. The daily cap and the tasks live in `store/earnStore.ts`.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AD_UNITS } from '@/config/ads';
import { Confetti } from '@/components/verified/Confetti';
import { getMobileAds, hasNativeAds } from '@/lib/ads/mobileAds';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import {
  ADS_PER_DAY,
  AD_REWARD_COINS,
  FOLLOW_TASK_COINS,
  LIKE_TASK_COINS,
  hoursUntilTomorrow,
  isClaimedToday,
  useEarnStore,
} from '@/store/earnStore';
import { useGiftStore } from '@/store/giftStore';
import { usePrivateStore } from '@/store/privateStore';
import { useProfileStore } from '@/store/profileStore';
import { useSuggestedStore } from '@/store/suggestedStore';
import { go, goBack } from '@/utils/navigation';

/** The sponsored product, kept in the project so the card always has art. */
const AD_IMAGE = require('@/assets/ads/ad-headphones.jpg');
const AD_SECONDS = 15;

const HOW_IT_WORKS = [
  'Watch the full 15 second ad. The coins land when the ad ends.',
  'Leave early and you get nothing. The page asks first.',
  `You can watch ${ADS_PER_DAY} ads a day. After that the button waits for tomorrow.`,
  'The tasks below pay a few coins each. Coins never expire.',
];

export default function WatchAdsScreen() {
  const theme = useTheme();
  const layout = useLayout();
  const balance = useGiftStore((state) => state.balance);
  const me = useProfileStore((state) => state.me);
  const viewerId = useProfileStore((state) => state.users[state.me]?.id);
  const following = useProfileStore((state) => state.following);
  const requested = usePrivateStore((state) => state.requested);
  const suggested = useSuggestedStore((state) => state.suggested);

  const watchedToday = useEarnStore((state) => state.watchedOn());
  const likeDone = useEarnStore((state) => state.likeDone);
  const followDone = useEarnStore((state) => state.followDone);
  const followTaskUsername = useEarnStore((state) => state.followTaskUsername);
  const lastCheckInDay = useEarnStore((state) => state.lastCheckInDay);

  const [addOpen, setAddOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [added, setAdded] = useState<number | null>(null);
  const [burst, setBurst] = useState(false);

  const limitReached = watchedToday >= ADS_PER_DAY;
  const checkedInToday = isClaimedToday(lastCheckInDay);
  const hoursLeft = hoursUntilTomorrow();

  // Pick a real account from the suggested list, so the task opens a profile
  // that exists. Keep the chosen handle while the person visits that profile.
  useEffect(() => {
    if (!me || !viewerId) return;
    void useSuggestedStore.getState().hydrate().then(() => {
      const store = useSuggestedStore.getState();
      if (store.loadedFor !== me) void store.refreshSuggested(true);
    }).catch(() => {});
  }, [me, viewerId]);
  const suggestedTarget = (suggested.find((user) => !user.isFollowing && !user.isRequested && !user.isPrivate)
    ?? suggested.find((user) => !user.isFollowing && !user.isRequested))?.username ?? null;
  useEffect(() => {
    if (!suggestedTarget || followTaskUsername) return;
    useEarnStore.getState().setFollowTaskUsername(suggestedTarget);
  }, [followTaskUsername, suggestedTarget]);
  const followTarget = followTaskUsername || suggestedTarget;

  // The follow task closes when the account comes back from that profile.
  useFocusEffect(
    useCallback(() => {
      const list = following[me] ?? [];
      const store = useEarnStore.getState();
      const target = store.followTaskUsername;
      if (!store.followDone && target && (list.includes(target) || requested.includes(target))) {
        store.completeFollow();
        setAdded(FOLLOW_TASK_COINS);
      }
    }, [following, me, requested])
  );

  // The success line stays until the page closes; the confetti runs once.
  useEffect(() => {
    if (added === null) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setBurst(true);
    const timer = setTimeout(() => setBurst(false), 1700);
    return () => clearTimeout(timer);
  }, [added]);

  const rewarded = () => {
    const result = useEarnStore.getState().finishAd();
    setAddOpen(false);
    if (result.granted) setAdded(result.amount);
  };

  const likeTask = () => {
    if (useEarnStore.getState().completeLike()) setAdded(LIKE_TASK_COINS);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/gift/shop')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          Watch Ads to Earn Free Gifts
        </Text>
        <Pressable
          onPress={() => setInfoOpen(true)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="How it works">
          <Ionicons name="help-circle-outline" size={26} color={theme.text} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingHorizontal: layout.gutter, paddingBottom: layout.safeBottom + 32 },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* Balance */}
        <View style={[styles.balanceCard, { backgroundColor: theme.earnSurface }]}>
          <Text style={styles.balanceCoin}>🪙</Text>
          <Text style={[styles.balanceText, { color: theme.earnText }]}>
            You have {balance.toLocaleString('en-US')} Coins
          </Text>
        </View>

        {/* The ad card */}
        <View style={styles.adCard}>
          <Image
            source={AD_IMAGE}
            style={styles.adImage}
            resizeMode="cover"
            accessibilityLabel="Sponsored ad: Quiet Comfort Headphones"
          />
          <View style={styles.adTopRow}>
            <View style={[styles.adPill, { backgroundColor: theme.adBadge }]}>
              <Text style={styles.adPillText}>Sponsored</Text>
            </View>
            <View style={[styles.adPill, styles.adPillRow, { backgroundColor: theme.adBadge }]}>
              <Ionicons name="timer-outline" size={13} color={theme.overlayText} />
              <Text style={styles.adPillText}>Ad · {AD_SECONDS}s</Text>
            </View>
          </View>
          <View style={styles.adBottom}>
            <Text style={styles.adTitle} numberOfLines={1}>
              NEW • Quiet Comfort Headphones
            </Text>
            <View style={styles.adRewardRow}>
              <View style={[styles.rewardPill, { backgroundColor: theme.giftText }]}>
                <Text style={styles.rewardCoin}>🪙</Text>
                <Text style={[styles.rewardText, { color: theme.giftSurface }]}>
                  Reward: +{AD_REWARD_COINS} Coins
                </Text>
              </View>
              <Pressable
                onPress={() => setPaused((value) => !value)}
                style={[styles.pauseButton, { backgroundColor: theme.adBadge }]}
                accessibilityRole="button"
                accessibilityLabel={paused ? 'Play the ad' : 'Pause the ad'}>
                <Ionicons name={paused ? 'play' : 'pause'} size={16} color={theme.overlayText} />
              </Pressable>
            </View>
          </View>
        </View>

        {/* Watch Ad */}
        <GradientButton
          label={Platform.OS === 'android' ? 'Rewarded ads are disabled on Android' : limitReached ? 'Limit reached, come back tomorrow' : 'Watch Ad'}
          disabled={limitReached || Platform.OS === 'android'}
          onPress={() => setAddOpen(true)}
        />
        <Text style={[styles.hint, { color: theme.textMuted }]}>
          Watch the full {AD_SECONDS}-second ad to earn {AD_REWARD_COINS} coins • Ads help keep
          Esogram free
        </Text>

        {/* Success: the coins are in the wallet above, and the gift picker is one tap away. */}
        {added !== null ? (
          <View style={[styles.successCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.successLine}>
              <Ionicons name="checkmark-circle" size={24} color={theme.closeFriend} />
              <Text style={[styles.successText, { color: theme.text }]}>+{added} Coins added</Text>
            </View>
            <Pressable
              onPress={() => go('/gifts')}
              style={[styles.giftNow, { backgroundColor: theme.ai }]}
              accessibilityRole="button"
              accessibilityLabel="Send Gift Now">
              <Text style={[styles.giftNowText, { color: theme.onAccent }]}>Send Gift Now</Text>
              <Ionicons name="arrow-forward" size={18} color={theme.onAccent} />
            </Pressable>
          </View>
        ) : null}

        {/* Tasks */}
        <Text style={[styles.section, { color: theme.text }]}>Earn Free Coins</Text>

        <TaskRow
          icon="heart"
          iconColor={theme.aiGradientEnd}
          title="Like this Reel"
          detail={`Earn ${LIKE_TASK_COINS} coins`}
          done={likeDone}
          actionLabel="Go"
          onAction={likeTask}
        />
        {followTarget ? (
          <TaskRow
            icon="person"
            iconColor={theme.google}
            title={`Follow @${followTarget}`}
            detail={`Earn ${FOLLOW_TASK_COINS} coins`}
            done={followDone}
            actionLabel="Go"
            onAction={() => {
              useEarnStore.getState().setFollowTaskUsername(followTarget);
              go(`/profile/${encodeURIComponent(followTarget)}`);
            }}
          />
        ) : null}
        <TaskRow
          icon="calendar"
          iconColor={theme.earnCalendar}
          title="Daily Check-in"
          detail="Earn up to 30 coins with a streak"
          done={false}
          note={checkedInToday ? `Available in ${hoursLeft}h` : undefined}
          actionLabel="Go"
          onAction={() => go('/ads/checkin')}
        />

        <Text style={[styles.footNote, { color: theme.textMuted }]}>
          {ADS_PER_DAY - watchedToday > 0
            ? `${ADS_PER_DAY - watchedToday} of ${ADS_PER_DAY} ads left today.`
            : 'You watched all ads for today.'}
        </Text>
      </ScrollView>

      <Confetti visible={burst} />

      {/* A fresh player each time, so the clock always starts at 15 seconds. */}
      {addOpen ? (
        <AdPlayer
          paused={paused}
          onTogglePause={() => setPaused((value) => !value)}
          onRewarded={rewarded}
          onClose={() => setAddOpen(false)}
        />
      ) : null}

      {/* How it works */}
      <Modal visible={infoOpen} transparent animationType="fade" onRequestClose={() => setInfoOpen(false)}>
        <View style={styles.infoRoot}>
          <Pressable
            style={styles.backdrop}
            onPress={() => setInfoOpen(false)}
            accessibilityLabel="Close How it works"
          />
          <View style={[styles.infoCard, { backgroundColor: theme.background }]}>
            <Text style={[styles.infoTitle, { color: theme.text }]}>How it works</Text>
            {HOW_IT_WORKS.map((line) => (
              <View key={line} style={styles.infoRow}>
                <Ionicons name="checkmark-circle" size={18} color={theme.accent} />
                <Text style={[styles.infoText, { color: theme.textMuted }]}>{line}</Text>
              </View>
            ))}
            <Pressable
              onPress={() => setInfoOpen(false)}
              style={[styles.infoButton, { backgroundColor: theme.accent }]}
              accessibilityRole="button"
              accessibilityLabel="Got it">
              <Text style={[styles.infoButtonText, { color: theme.onAccent }]}>Got it</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

/** A pink to purple button, made from two blocks because the app has no gradient package. */
function GradientButton({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={label}
      style={[
        styles.gradient,
        { backgroundColor: disabled ? theme.surface : theme.aiGradientEnd },
      ]}>
      {disabled ? null : (
        <View style={[styles.gradientRight, { backgroundColor: theme.ai }]} pointerEvents="none" />
      )}
      <Text
        style={[
          styles.gradientText,
          {
            color: disabled ? theme.textMuted : theme.onAccent,
            fontSize: disabled ? 15 : 20,
          },
        ]}>
        {label}
      </Text>
    </Pressable>
  );
}

function TaskRow({
  icon,
  iconColor,
  title,
  detail,
  done,
  note,
  actionLabel,
  onAction,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  title: string;
  detail: string;
  done: boolean;
  note?: string;
  actionLabel: string;
  onAction: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.task, { backgroundColor: theme.surface }]}>
      <View style={[styles.taskIcon, { backgroundColor: iconColor }]}>
        <Ionicons name={icon} size={20} color={theme.overlayText} />
      </View>
      <View style={styles.taskBody}>
        <Text style={[styles.taskTitle, { color: theme.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.taskDetail, { color: theme.textMuted }]}>{detail}</Text>
      </View>
      {done ? (
        <View style={styles.completedRow}>
          <Text style={[styles.completed, { color: theme.closeFriend }]}>Completed</Text>
          <Ionicons name="checkmark" size={18} color={theme.closeFriend} />
        </View>
      ) : note ? (
        <Text style={[styles.note, { color: theme.textMuted }]}>{note}</Text>
      ) : (
        <Pressable
          onPress={onAction}
          style={[styles.goButton, { backgroundColor: theme.ai }]}
          accessibilityRole="button"
          accessibilityLabel={`${actionLabel}, ${title}`}>
          <Text style={[styles.goText, { color: theme.onAccent }]}>{actionLabel}</Text>
          <Ionicons name="arrow-forward" size={15} color={theme.onAccent} />
        </Pressable>
      )}
    </View>
  );
}

/**
 * The full-screen ad. It runs for 15 seconds and has no skip. Back asks first,
 * and leaving early pays nothing. The reward handler is called once, only when
 * the clock reaches zero or Google reports EARNED_REWARD.
 */
function AdPlayer({
  paused,
  onTogglePause,
  onRewarded,
  onClose,
}: {
  paused: boolean;
  onTogglePause: () => void;
  onRewarded: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [left, setLeft] = useState(AD_SECONDS);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const done = useRef(false);
  const native = Platform.OS !== 'android' && hasNativeAds();

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    onRewarded();
  }, [onRewarded]);

  // The demo clock. A native build uses Google's ad and its reward event instead.
  useEffect(() => {
    if (paused || native || confirmOpen) return;
    const timer = setInterval(() => {
      setLeft((value) => Math.max(0, Math.round((value - 0.1) * 10) / 10));
    }, 100);
    return () => clearInterval(timer);
  }, [confirmOpen, native, paused]);

  useEffect(() => {
    if (left <= 0) finish();
  }, [finish, left]);

  useEffect(() => {
    if (Platform.OS === 'android') return;
    const ads = getMobileAds();
    const Rewarded = ads?.RewardedAd;
    const events = ads?.RewardedAdEventType;
    if (!Rewarded || !events) return;
    const ad = Rewarded.createForAdRequest(AD_UNITS.rewardedCoins);
    const offLoaded = ad.addAdEventListener(events.LOADED, () => ad.show());
    const offReward = ad.addAdEventListener(events.EARNED_REWARD, () => finish());
    ad.load();
    return () => {
      offLoaded();
      offReward();
    };
  }, [finish]);

  const askLeave = () => {
    if (done.current) {
      onClose();
      return;
    }
    setConfirmOpen(true);
  };

  const progress = Math.min(1, 1 - left / AD_SECONDS);

  return (
    <View
      style={[
        styles.playerRoot,
        { backgroundColor: theme.mediaBackground, paddingTop: insets.top + 8 },
      ]}>
        <View style={styles.playerTop}>
          <Pressable
            onPress={askLeave}
            style={styles.playerIcon}
            accessibilityRole="button"
            accessibilityLabel="Leave the ad">
            <Ionicons name="chevron-back" size={26} color={theme.overlayText} />
          </Pressable>
          <View style={[styles.adPill, { backgroundColor: theme.adBadge }]}>
            <Text style={styles.adPillText}>Sponsored</Text>
          </View>
          <Text style={styles.playerTimer}>{Math.ceil(left)}s</Text>
        </View>

        <View style={styles.playerStage}>
          <Image source={AD_IMAGE} style={styles.playerImage} resizeMode="cover" />
        </View>

        <View style={[styles.playerBottom, { paddingBottom: insets.bottom + 20 }]}>
          <Text style={[styles.playerTitle, { color: theme.overlayText }]}>
            NEW • Quiet Comfort Headphones
          </Text>
          <Text style={[styles.playerHint, { color: theme.overlayMuted }]}>
            Watch to the end to get your {AD_REWARD_COINS} coins.
          </Text>
          <View style={[styles.track, { backgroundColor: theme.overlayBorder }]}>
            <View
              style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: theme.aiGradientEnd }]}
            />
          </View>
          <Pressable
            onPress={onTogglePause}
            style={[styles.playerPause, { backgroundColor: theme.overlayFill }]}
            accessibilityRole="button"
            accessibilityLabel={paused ? 'Play the ad' : 'Pause the ad'}>
            <Ionicons name={paused ? 'play' : 'pause'} size={20} color={theme.overlayText} />
          </Pressable>
        </View>

        {confirmOpen ? (
          <View style={[styles.confirmRoot, { backgroundColor: theme.scrim }]}>
            <View style={[styles.confirmCard, { backgroundColor: theme.elevated }]}>
              <Text style={[styles.confirmTitle, { color: theme.text }]}>Leave this ad?</Text>
              <Text style={[styles.confirmText, { color: theme.textMuted }]}>
                You will lose your {AD_REWARD_COINS} coin reward.
              </Text>
              <View style={styles.confirmActions}>
                <Pressable
                  onPress={() => setConfirmOpen(false)}
                  style={[styles.confirmButton, { backgroundColor: theme.surface }]}
                  accessibilityRole="button"
                  accessibilityLabel="Keep watching">
                  <Text style={[styles.confirmButtonText, { color: theme.text }]}>Keep watching</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setConfirmOpen(false);
                    onClose();
                  }}
                  style={[styles.confirmButton, { backgroundColor: theme.danger }]}
                  accessibilityRole="button"
                  accessibilityLabel="Leave the ad">
                  <Text style={[styles.confirmButtonText, { color: theme.onAccent }]}>Leave</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}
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
  title: { flex: 1, textAlign: 'center', fontSize: 20, fontWeight: '700' },

  body: { paddingTop: 14, gap: 12, width: '100%', maxWidth: 600, alignSelf: 'center' },

  balanceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 46,
  },
  balanceCoin: { fontSize: 18 },
  balanceText: { fontSize: 15, fontWeight: '500' },

  adCard: {
    borderRadius: 18,
    overflow: 'hidden',
    aspectRatio: 1.45,
    justifyContent: 'space-between',
  },
  adImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  adTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 12,
  },
  adPill: {
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  adPillRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  adPillText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  adBottom: { padding: 12, gap: 8 },
  adTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  adRewardRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rewardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  rewardCoin: { fontSize: 14 },
  rewardText: { fontSize: 16, fontWeight: '700' },
  pauseButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },

  gradient: {
    minHeight: 54,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 16,
  },
  gradientRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: '55%',
  },
  gradientText: { fontWeight: '700', textAlign: 'center' },

  hint: { fontSize: 13, lineHeight: 18, textAlign: 'center', paddingHorizontal: 4 },

  successCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  successLine: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' },
  successText: { fontSize: 16, fontWeight: '700' },
  giftNow: {
    minHeight: 46,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  giftNowText: { fontSize: 16, fontWeight: '700' },

  section: { fontSize: 22, fontWeight: '700', marginTop: 10 },

  task: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 70,
  },
  taskIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  taskBody: { flex: 1, minWidth: 0 },
  taskTitle: { fontSize: 18, fontWeight: '700' },
  taskDetail: { fontSize: 14, marginTop: 2 },
  completedRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  completed: { fontSize: 15, fontWeight: '500' },
  note: { fontSize: 14 },
  goButton: {
    minHeight: 38,
    minWidth: 72,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  goText: { fontSize: 16, fontWeight: '700' },

  footNote: { fontSize: 12, textAlign: 'center', marginTop: 4 },

  infoRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0, 0, 0, 0.4)' },
  infoCard: { width: '100%', maxWidth: 360, borderRadius: 18, padding: 20, gap: 12 },
  infoTitle: { fontSize: 20, fontWeight: '700' },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  infoText: { flex: 1, fontSize: 14, lineHeight: 20 },
  infoButton: {
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  infoButtonText: { fontSize: 16, fontWeight: '700' },

  playerRoot: { ...StyleSheet.absoluteFillObject, zIndex: 30 },
  playerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  playerIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  playerTimer: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', minWidth: 44, textAlign: 'right' },
  playerStage: { flex: 1, overflow: 'hidden' },
  playerImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  playerTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  playerHint: { fontSize: 13, textAlign: 'center' },
  playerBottom: { paddingHorizontal: 24, paddingTop: 8, gap: 12, alignItems: 'center' },
  track: { height: 4, borderRadius: 2, width: '100%', overflow: 'hidden' },
  fill: { height: 4 },
  playerPause: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },

  confirmRoot: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  confirmCard: { width: '100%', maxWidth: 340, borderRadius: 18, padding: 20, gap: 10 },
  confirmTitle: { fontSize: 18, fontWeight: '700' },
  confirmText: { fontSize: 14, lineHeight: 20 },
  confirmActions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  confirmButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  confirmButtonText: { fontSize: 14, fontWeight: '700' },
});
