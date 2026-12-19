/**
 * Rewarded ad: full screen, 15 seconds, a progress bar and a countdown.
 *
 * The user chooses this ad, so the reward is guaranteed once the bar fills.
 * Close unlocks after five seconds. A real rewarded ad plays in a native
 * build; this screen is the same flow with a demo player otherwise, so the
 * reward path, the countdown and the confetti can be used today.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AD_COLORS, PLACEMENTS, type AdReward } from '@/config/ads';
import { recordAdClick, recordAdImpression } from '@/lib/adsApi';
import { getMobileAds } from '@/lib/ads/mobileAds';
import { useAdConsentAllowed } from '@/lib/ads/useAdConsentAllowed';

type Props = {
  visible: boolean;
  reward: AdReward | null;
  onClose: () => void;
  onRewarded: (reward: AdReward) => void;
};

const TOTAL = PLACEMENTS.rewardedDurationSec;
const CLOSE_AT = PLACEMENTS.rewardedCloseAfterSec;

export function RewardedAdModal({ visible, reward, onClose, onRewarded }: Props) {
  const insets = useSafeAreaInsets();
  const consentAllowed = useAdConsentAllowed();
  const [elapsed, setElapsed] = useState(0);
  const [earned, setEarned] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const confetti = useRef(new Animated.Value(0)).current;
  const rewardedRef = useRef(false);
  const recorded = useRef(false);

  // Reset each time the sheet opens.
  useEffect(() => {
    if (!visible) return;
    setElapsed(0);
    setEarned(false);
    setToast(null);
    rewardedRef.current = false;
    recorded.current = false;
    confetti.setValue(0);
  }, [confetti, visible]);

  useEffect(() => {
    if (!visible || !reward || recorded.current) return;
    recorded.current = true;
    void recordAdImpression({
      adUnitId: 'rewarded',
      placement: 'ai_studio',
      type: 'REWARDED',
      rewardType: reward.type,
      rewardAmount: reward.amount,
    });
  }, [reward, visible]);

  // Demo player clock. Stops when the reward is earned or the sheet closes.
  useEffect(() => {
    if (!visible || earned) return;
    const timer = setInterval(() => {
      setElapsed((value) => Math.min(TOTAL, value + 0.1));
    }, 100);
    return () => clearInterval(timer);
  }, [earned, visible]);

  useEffect(() => {
    if (!visible || earned || elapsed < TOTAL || !reward) return;
    setEarned(true);
    if (!rewardedRef.current) {
      rewardedRef.current = true;
      onRewarded(reward);
      setToast(`+${reward.amount} ${reward.type === 'COINS' ? 'Coins' : 'AI Generation'}`);
      Animated.timing(confetti, { toValue: 1, duration: 700, useNativeDriver: true }).start();
    }
  }, [confetti, earned, elapsed, onRewarded, reward, visible]);

  // A native build plays Google's rewarded ad instead of the demo clock.
  useEffect(() => {
    if (!visible || !reward || !consentAllowed) return;
    const ads = getMobileAds();
    const Rewarded = ads?.RewardedAd;
    const events = ads?.RewardedAdEventType;
    if (!Rewarded || !events) return;
    const ad = Rewarded.createForAdRequest('rewarded');
    const offLoaded = ad.addAdEventListener(events.LOADED, () => ad.show());
    const offReward = ad.addAdEventListener(events.EARNED_REWARD, () => {
      setElapsed(TOTAL);
    });
    ad.load();
    return () => {
      offLoaded();
      offReward();
    };
  }, [consentAllowed, reward, visible]);

  if (!reward) return null;

  const progress = Math.min(1, elapsed / TOTAL);
  const canClose = elapsed >= CLOSE_AT || earned;

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={() => canClose && onClose()}>
      <View style={styles.root}>
        <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
          <View style={styles.topBadges}>
            <View style={styles.adTag}>
              <Text style={styles.adTagText}>Ad</Text>
            </View>
            <Text style={styles.timer}>{Math.max(0, Math.ceil(TOTAL - elapsed))}s</Text>
          </View>
          <Pressable
            disabled={!canClose}
            onPress={onClose}
            style={[styles.close, { opacity: canClose ? 1 : 0.5 }]}
            accessibilityRole="button"
            accessibilityLabel={canClose ? 'Close rewarded ad' : `Close in ${Math.ceil(CLOSE_AT - elapsed)} seconds`}>
            <Ionicons name="close" size={20} color="#FFFFFF" />
          </Pressable>
        </View>

        <View style={styles.stage}>
          <Ionicons name="play-circle-outline" size={64} color="rgba(255,255,255,0.35)" />
          <Text style={styles.stageTitle}>{earned ? 'Reward earned' : 'Rewarded video'}</Text>
          <Text style={styles.stageBody}>
            {earned ? 'Thanks for watching.' : 'Watch to the end to get your reward.'}
          </Text>
        </View>

        <View
          style={[
            styles.rewardPill,
            { backgroundColor: AD_COLORS.rewardBg, bottom: insets.bottom + 84 },
          ]}>
          <Text style={styles.rewardText}>Reward: {reward.label}</Text>
        </View>

        <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
          </View>
          <Pressable
            onPress={() => {
              void recordAdClick({ adUnitId: 'rewarded', placement: 'ai_studio', type: 'REWARDED' });
            }}
            accessibilityRole="link"
            accessibilityLabel="Visit the advertiser">
            <Text style={styles.learnMore}>Learn more</Text>
          </Pressable>
        </View>

        {earned && toast ? (
          <Animated.View
            style={[
              styles.toast,
              {
                opacity: confetti,
                transform: [
                  {
                    translateY: confetti.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }),
                  },
                ],
                bottom: insets.bottom + 28,
              },
            ]}
            pointerEvents="none">
            <Text style={styles.toastIcon}>🎉</Text>
            <Text style={styles.toastText}>{toast}</Text>
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    zIndex: 3,
  },
  topBadges: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  adTag: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  adTagText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  timer: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  close: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: AD_COLORS.closeBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 32,
  },
  stageTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  stageBody: { color: '#D3D3D3', fontSize: 13, textAlign: 'center' },
  rewardPill: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
  },
  rewardText: { color: AD_COLORS.rewardText, fontSize: 13, fontWeight: '800' },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    gap: 12,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
    overflow: 'hidden',
  },
  progressFill: { height: 4, backgroundColor: '#FFFFFF' },
  learnMore: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.85)',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  toastIcon: { fontSize: 18 },
  toastText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});
