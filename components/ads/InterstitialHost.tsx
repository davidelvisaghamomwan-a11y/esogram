/**
 * The one place an interstitial can appear.
 *
 * It is mounted at the root, so the store decides when it is due and a screen
 * only asks. It never opens over a live video or a story: those screens cannot
 * request one, and the store refuses `live`, `reels`, `stories` and `camera`.
 * Close unlocks after five seconds, so the ad cannot trap the user.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AD_COLORS } from '@/config/ads';
import { recordAdClick, recordAdImpression } from '@/lib/adsApi';
import { getMobileAds } from '@/lib/ads/mobileAds';
import { useAdConsentAllowed } from '@/lib/ads/useAdConsentAllowed';
import { useAdStore } from '@/store/adStore';
import { useTheme } from '@/lib/theme';
import { useRouter } from 'expo-router';
import { AdBadge } from './AdBadge';

const CLOSE_AT = 5;

export function InterstitialHost() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const visible = useAdStore((state) => state.interstitialVisible);
  const placement = useAdStore((state) => state.interstitialPlacement);
  const closeInterstitial = useAdStore((state) => state.closeInterstitial);
  const consentAllowed = useAdConsentAllowed();
  const [elapsed, setElapsed] = useState(0);
  const recorded = useRef(false);

  useEffect(() => {
    if (!visible) {
      setElapsed(0);
      recorded.current = false;
      return;
    }
    const timer = setInterval(() => setElapsed((value) => value + 5), 1000);
    return () => clearInterval(timer);
  }, [visible]);

  useEffect(() => {
    if (!visible || recorded.current) return;
    recorded.current = true;
    void recordAdImpression({
      adUnitId: 'interstitial',
      placement: placement ?? 'publish',
      type: 'INTERSTITIAL',
    });
  }, [placement, visible]);

  // A native build shows Google's interstitial; otherwise the card below runs.
  useEffect(() => {
    if (!visible || !consentAllowed) return;
    const ads = getMobileAds();
    const Interstitial = ads?.InterstitialAd;
    const events = ads?.AdEventType;
    if (!Interstitial || !events?.CLOSED) return;
    const ad = Interstitial.createForAdRequest('interstitial');
    const offLoaded = ad.addAdEventListener(events.LOADED, () => ad.show());
    const offClosed = ad.addAdEventListener(events.CLOSED, closeInterstitial);
    ad.load();
    return () => {
      offLoaded();
      offClosed();
    };
  }, [closeInterstitial, consentAllowed, visible]);

  if (!visible) return null;
  const canClose = elapsed >= CLOSE_AT;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => canClose && closeInterstitial()}>
      <View style={styles.root}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <AdBadge light />
          <Pressable
            disabled={!canClose}
            onPress={closeInterstitial}
            style={[styles.close, { opacity: canClose ? 1 : 0.55 }]}
            accessibilityRole="button"
            accessibilityLabel={canClose ? 'Close ad' : `Close in ${CLOSE_AT - Math.floor(elapsed)} seconds`}>
            <Ionicons name="close" size={20} color="#FFFFFF" />
          </Pressable>
        </View>

        <View style={styles.body}>
          <View style={styles.card}>
            <Text style={[styles.kicker, { color: theme.textMuted }]}>Sponsored</Text>
            <Text style={[styles.title, { color: theme.text }]}>Esogram Premium</Text>
            <Text style={[styles.text, { color: theme.textMuted }]}>
              Remove every ad and keep every feature. You can turn ads off in Ad settings.
            </Text>
            <Pressable
              onPress={() => {
                void recordAdClick({ adUnitId: 'interstitial', placement: placement ?? 'publish', type: 'INTERSTITIAL' });
                closeInterstitial();
                router.push('/ads/settings' as never);
              }}
              style={styles.cta}
              accessibilityRole="button"
              accessibilityLabel="See premium plans">
              <Text style={styles.ctaText}>SEE PLANS</Text>
            </Pressable>
          </View>
        </View>

        <Text style={[styles.timer, { paddingBottom: insets.bottom + 12 }]}>
          {canClose ? 'Tap X to continue' : `You can close this in ${CLOSE_AT - Math.floor(elapsed)}s`}
        </Text>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  close: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: AD_COLORS.closeBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 22,
    gap: 8,
  },
  kicker: { fontSize: 11, fontWeight: '700' },
  title: { fontSize: 22, fontWeight: '800' },
  text: { fontSize: 13, lineHeight: 19 },
  cta: {
    marginTop: 10,
    minHeight: 44,
    borderRadius: 9,
    backgroundColor: AD_COLORS.ctaBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: { color: AD_COLORS.ctaText, fontSize: 13, fontWeight: '800', letterSpacing: 0.4 },
  timer: { color: '#D3D3D3', fontSize: 12, textAlign: 'center' },
});
