/**
 * Native AdMob rewarded video. AI credits are granted only after the Worker
 * receives and verifies Google's signed server-side verification callback.
 */
import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { auth } from '@/lib/firebase';
import { cancelAdRewardSession, createAdRewardSession, fetchAdRewardSession, recordAdImpression } from '@/lib/adsApi';
import { getMobileAds, initializeMobileAds } from '@/lib/ads/mobileAds';
import { useNotificationStore } from '@/store/notificationStore';
import type { AdReward } from '@/config/ads';

type Props = {
  visible: boolean;
  reward: AdReward | null;
  onClose: () => void;
  onRewarded: (reward: AdReward) => void;
};

export function RewardedAdModal({ visible, reward, onClose, onRewarded }: Props) {
  const [message, setMessage] = useState('Preparing a rewarded video…');
  const onRewardedRef = useRef(onRewarded);
  const onCloseRef = useRef(onClose);
  const completedRef = useRef(false);

  onRewardedRef.current = onRewarded;
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!visible || !reward) return;
    let active = true;
    let adShown = false;
    let clientEarned = false;
    let adClosed = false;
    let activeSessionId: string | null = null;
    const cancelPendingSession = () => {
      if (activeSessionId && !clientEarned && !completedRef.current) {
        void cancelAdRewardSession(activeSessionId);
      }
    };
    const unsubscribe: (() => void)[] = [];
    completedRef.current = false;
    setMessage('Preparing a rewarded video…');

    const start = async () => {
      if (Platform.OS === 'web') {
        setMessage('Rewarded videos are available in the installed Android or iOS app.');
        return;
      }

      const ads = getMobileAds();
      const Rewarded = ads?.RewardedAd;
      const rewardEvents = ads?.RewardedAdEventType;
      const adEvents = ads?.AdEventType;
      const userId = auth?.currentUser?.uid;
      if (!Rewarded || !rewardEvents || !adEvents || !userId) {
        useNotificationStore.getState().flash('A signed-in native app with AdMob is required');
        onCloseRef.current();
        return;
      }

      const adsReady = await initializeMobileAds();
      if (!active) return;
      if (!adsReady) {
        useNotificationStore.getState().flash('Ad consent is required before requesting a rewarded video');
        onCloseRef.current();
        return;
      }

      const session = await createAdRewardSession();
      if (!active) return;
      if (!session) {
        useNotificationStore.getState().flash('A rewarded video is unavailable right now');
        onCloseRef.current();
        return;
      }

      activeSessionId = session.sessionId;
      const ad = Rewarded.createForAdRequest(session.adUnitId, {
        serverSideVerificationOptions: {
          userId: session.userId,
          customData: session.customData,
        },
      });

      unsubscribe.push(
        ad.addAdEventListener(rewardEvents.LOADED, () => {
          if (!active || adShown) return;
          adShown = true;
          setMessage('Advert loaded. Watch it to the end to earn your AI credit.');
          void recordAdImpression({
            adUnitId: session.adUnitId,
            placement: 'ai_studio',
            type: 'REWARDED',
            rewardType: 'AI_GENERATION',
            rewardAmount: 1,
          });
          ad.show();
        }),
        ad.addAdEventListener(rewardEvents.EARNED_REWARD, async () => {
          if (!active || completedRef.current) return;
          clientEarned = true;
          setMessage('Checking your reward securely…');
          // Google's SSV callback can arrive after the client-side reward event.
          // Never grant locally; wait until the Worker confirms the signed callback.
          for (let attempt = 0; attempt < 30 && active; attempt++) {
            const result = await fetchAdRewardSession(session.sessionId);
            if (result?.status === 'completed') {
              completedRef.current = true;
              onRewardedRef.current(reward);
              setMessage('Your AI credit has been added.');
              if (adClosed) onCloseRef.current();
              return;
            }
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }
          if (active) {
            setMessage('Your advert finished. Verification is still pending; your balance will update automatically.');
            if (adClosed) onCloseRef.current();
          }
        }),
        ad.addAdEventListener(adEvents.CLOSED, () => {
          adClosed = true;
          if (active && !clientEarned) {
            cancelPendingSession();
            onCloseRef.current();
          }
        }),
        ad.addAdEventListener(adEvents.ERROR, () => {
          if (active) {
            cancelPendingSession();
            useNotificationStore.getState().flash('The advert could not load. Please try again later.');
            onCloseRef.current();
          }
        })
      );

      ad.load();
    };

    void start().catch(() => {
      if (active) {
        cancelPendingSession();
        useNotificationStore.getState().flash('The advert could not start. No credits were added.');
        onCloseRef.current();
      }
    });

    return () => {
      active = false;
      cancelPendingSession();
      unsubscribe.forEach((remove) => remove());
    };
  }, [reward, visible]);

  if (Platform.OS !== 'web') return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>Rewarded video</Text>
          <Text style={styles.message}>{message}</Text>
          <Pressable onPress={onClose} style={styles.button} accessibilityRole="button">
            <Text style={styles.buttonText}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: '#171717', borderRadius: 16, padding: 20, gap: 14 },
  title: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  message: { color: '#D5D5D5', fontSize: 13, lineHeight: 19 },
  button: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#FFFFFF' },
  buttonText: { color: '#111111', fontWeight: '800' },
});
