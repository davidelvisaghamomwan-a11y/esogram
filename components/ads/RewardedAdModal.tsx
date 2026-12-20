import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AD_COLORS, AD_UNITS, type AdReward } from '@/config/ads';
import { createAdRewardSession, fetchAdRewardSession, recordAdClick, recordAdImpression } from '@/lib/adsApi';
import { getMobileAds, hasNativeAds } from '@/lib/ads/mobileAds';

type Props = {
  visible: boolean;
  reward: AdReward | null;
  onClose: () => void;
  /** Called only after a signed AdMob SSV callback credits the D1 wallet. */
  onRewarded: (reward: AdReward) => void;
};

type Status = 'loading' | 'watching' | 'verifying' | 'granted' | 'test_complete' | 'error';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function RewardedAdModal({ visible, reward, onClose, onRewarded }: Props) {
  const insets = useSafeAreaInsets();
  const [status, setStatus] = useState<Status>('loading');
  const [message, setMessage] = useState('Preparing a secure rewarded ad…');
  const [canClose, setCanClose] = useState(false);
  const confetti = useRef(new Animated.Value(0)).current;
  const rewardedRef = useRef(false);
  const verifyingRef = useRef(false);
  const onRewardedRef = useRef(onRewarded);

  useEffect(() => { onRewardedRef.current = onRewarded; }, [onRewarded]);

  useEffect(() => {
    if (!visible || !reward) return;
    let active = true;
    let ad: { load: () => void; show: () => void; addAdEventListener: (event: string, handler: (payload?: unknown) => void) => () => void } | null = null;
    const unsubscribers: Array<() => void> = [];
    rewardedRef.current = false;
    verifyingRef.current = false;
    setStatus('loading');
    setMessage('Preparing a secure rewarded ad…');
    setCanClose(false);
    confetti.setValue(0);

    const verifyReward = async (sessionId: string) => {
      if (!active || rewardedRef.current) return;
      verifyingRef.current = true;
      setCanClose(false);
      setStatus('verifying');
      setMessage('Google is confirming your completed ad. Keep Esogram open for a moment.');
      for (let attempt = 0; attempt < 60 && active; attempt += 1) {
        try {
          const result = await fetchAdRewardSession(sessionId);
          if (result.status === 'granted') {
            if (rewardedRef.current) return;
            rewardedRef.current = true;
            setStatus('granted');
            setCanClose(true);
            setMessage('Reward verified and added to your Esogram account.');
            Animated.timing(confetti, { toValue: 1, duration: 700, useNativeDriver: true }).start();
            onRewardedRef.current(reward);
            return;
          }
          if (result.status === 'expired') {
            setStatus('error');
            setCanClose(true);
            setMessage('This reward session expired before Google confirmed it. Please try again.');
            return;
          }
        } catch {
          // A temporary network error is retried while the short-lived session remains valid.
        }
        await wait(2000);
      }
      if (active && !rewardedRef.current) {
        setStatus('error');
        setCanClose(true);
        setMessage('Google has not confirmed this reward yet. Check your balance again shortly.');
      }
    };

    const start = async () => {
      if (!hasNativeAds()) {
        throw new Error('Rewarded ads are available only in an installed Android or iOS build, not Expo Go or web.');
      }
      const ads = getMobileAds();
      const Rewarded = ads?.RewardedAd;
      const events = ads?.RewardedAdEventType;
      if (!Rewarded || !events) throw new Error('The Google Mobile Ads SDK is not available in this build.');

      // Development builds use Google's official test unit only. They never
      // create a reward session or credit any wallet.
      if (__DEV__) {
        const testUnitId = AD_UNITS[reward.unit];
        if (!testUnitId) throw new Error('Google test rewarded-ad unit is not configured.');
        let testEarned = false;
        ad = Rewarded.createForAdRequest(testUnitId);
        unsubscribers.push(ad.addAdEventListener(events.LOADED, () => {
          if (!active) return;
          setStatus('watching');
          setMessage('Google test ad loaded. Complete it to verify the native ad flow.');
          ad?.show();
        }));
        unsubscribers.push(ad.addAdEventListener(events.EARNED_REWARD, () => {
          if (!active) return;
          testEarned = true;
          setStatus('test_complete');
          setCanClose(true);
          setMessage('Test ad completed successfully. Development builds do not add real points or AI credits.');
        }));
        if (ads?.AdEventType?.CLOSED) {
          unsubscribers.push(ad.addAdEventListener(ads.AdEventType.CLOSED, () => {
            if (!active) return;
            setCanClose(true);
            if (!testEarned) {
              setStatus('error');
              setMessage('The test ad closed without a completed reward.');
            }
          }));
        }
        if (ads?.AdEventType?.ERROR) {
          unsubscribers.push(ad.addAdEventListener(ads.AdEventType.ERROR, () => {
            if (!active) return;
            setStatus('error');
            setCanClose(true);
            setMessage('Google could not load the test ad.');
          }));
        }
        ad.load();
        return;
      }

      const session = await createAdRewardSession(reward.type);
      if (!active) return;
      if (session.adUnitId !== AD_UNITS[reward.unit]) {
        throw new Error('Rewarded ad unit configuration does not match the Worker. Update both production unit IDs.');
      }
      ad = Rewarded.createForAdRequest(session.adUnitId, {
        serverSideVerificationOptions: {
          userId: session.userId,
          customData: session.id,
        },
      });
      unsubscribers.push(ad.addAdEventListener(events.LOADED, () => {
        if (!active) return;
        setStatus('watching');
        setMessage('Watch the Google rewarded ad to completion.');
        ad?.show();
      }));
      unsubscribers.push(ad.addAdEventListener(events.EARNED_REWARD, () => {
        if (active) void verifyReward(session.id);
      }));
      if (ads?.AdEventType?.IMPRESSION) {
        unsubscribers.push(ad.addAdEventListener(ads.AdEventType.IMPRESSION, () => {
          void recordAdImpression({
            adUnitId: session.adUnitId,
            placement: 'ai_studio',
            type: 'REWARDED',
            rewardType: reward.type,
            rewardAmount: reward.amount,
          });
        }));
      }
      if (ads?.AdEventType?.CLICKED) {
        unsubscribers.push(ad.addAdEventListener(ads.AdEventType.CLICKED, () => {
          void recordAdClick({ adUnitId: session.adUnitId, placement: 'ai_studio', type: 'REWARDED' });
        }));
      }
      if (ads?.AdEventType?.CLOSED) {
        unsubscribers.push(ad.addAdEventListener(ads.AdEventType.CLOSED, () => {
          if (!active) return;
          if (verifyingRef.current && !rewardedRef.current) {
            setCanClose(false);
            return;
          }
          setCanClose(true);
          if (!rewardedRef.current) {
            setStatus('error');
            setMessage('The ad closed without a confirmed reward. No points were added.');
          }
        }));
      }
      if (ads?.AdEventType?.ERROR) {
        unsubscribers.push(ad.addAdEventListener(ads.AdEventType.ERROR, () => {
          if (!active) return;
          setStatus('error');
          setCanClose(true);
          setMessage('Google could not load this ad. Please try again later.');
        }));
      }
      ad.load();
    };

    void start().catch((error) => {
      if (!active) return;
      setStatus('error');
      setCanClose(true);
      setMessage(error instanceof Error ? error.message : 'Rewarded ad could not be started.');
    });

    return () => {
      active = false;
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [confetti, reward, visible]);

  if (!reward) return null;
  const progress = status === 'granted' || status === 'test_complete' ? 100 : status === 'verifying' ? 85 : status === 'watching' ? 45 : 10;
  const title = status === 'test_complete' ? 'Test ad complete' : status === 'granted' ? 'Reward verified' : status === 'verifying' ? 'Verifying reward' : status === 'error' ? 'Ad unavailable' : status === 'watching' ? 'Rewarded video' : 'Loading rewarded ad';

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={() => canClose && onClose()}>
      <View style={styles.root}>
        <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
          <View style={styles.topBadges}>
            <View style={styles.adTag}><Text style={styles.adTagText}>Google AdMob</Text></View>
            <Text style={styles.timer}>{status === 'granted' ? 'Done' : status === 'verifying' ? 'Checking' : status === 'error' ? 'Unavailable' : 'Ready'}</Text>
          </View>
          <Pressable disabled={!canClose} onPress={onClose} style={[styles.close, { opacity: canClose ? 1 : 0.45 }]} accessibilityRole="button" accessibilityLabel="Close rewarded ad">
            <Ionicons name="close" size={20} color="#FFFFFF" />
          </Pressable>
        </View>

        <View style={styles.stage}>
          <Ionicons name={status === 'granted' ? 'checkmark-circle' : status === 'error' ? 'alert-circle-outline' : 'play-circle-outline'} size={68} color={status === 'granted' ? '#45C486' : 'rgba(255,255,255,0.55)'} />
          <Text style={styles.stageTitle}>{title}</Text>
          <Text style={styles.stageBody}>{message}</Text>
          <View style={styles.rewardPill}><Text style={styles.rewardText}>Reward: {reward.label}</Text></View>
        </View>

        <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progress}%` }]} /></View>
          {canClose ? (
            <Pressable onPress={onClose} style={styles.doneButton} accessibilityRole="button"><Text style={styles.doneText}>{status === 'granted' ? 'Done' : 'Close'}</Text></Pressable>
          ) : null}
        </View>

        {status === 'granted' ? (
          <Animated.View style={[styles.toast, { opacity: confetti, bottom: insets.bottom + 28 }]} pointerEvents="none">
            <Text style={styles.toastIcon}>🎉</Text><Text style={styles.toastText}>Reward added</Text>
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, zIndex: 3 },
  topBadges: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  adTag: { backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 4, paddingHorizontal: 7, paddingVertical: 4 },
  adTagText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  timer: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  close: { width: 32, height: 32, borderRadius: 16, backgroundColor: AD_COLORS.closeBg, alignItems: 'center', justifyContent: 'center' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 32 },
  stageTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', textAlign: 'center' },
  stageBody: { color: '#D3D3D3', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  rewardPill: { marginTop: 10, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 16, backgroundColor: AD_COLORS.rewardBg },
  rewardText: { color: AD_COLORS.rewardText, fontSize: 13, fontWeight: '800' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, gap: 12 },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
  progressFill: { height: 4, backgroundColor: '#FFFFFF' },
  doneButton: { backgroundColor: '#FFFFFF', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  doneText: { color: '#111111', fontWeight: '800' },
  toast: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.85)', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 10 },
  toastIcon: { fontSize: 18 },
  toastText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});
