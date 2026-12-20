/**
 * Buy Coins — /gift/shop
 *
 * Deep links: esogram://gift/shop, https://esogram.app/gift/shop
 *
 * Web purchases use Stripe Checkout. Native purchases are reserved for Google Play
 * Billing and remain disabled until Play Billing receipt verification is configured.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { COIN_PACKS } from '@/data/mockGifts';
import { useGiftStore } from '@/store/giftStore';
import { createCoinCheckout } from '@/lib/giftApi';
import { go, goBack } from '@/utils/navigation';

export default function BuyCoinsScreen() {
  const theme = useTheme();
  const { safeBottom, contentMax } = useLayout();
  const balance = useGiftStore((state) => state.balance);

  const packs = COIN_PACKS;
  const [selected, setSelected] = useState(packs[1].id);
  const [busy, setBusy] = useState(false);
  const checkoutLock = useRef(false);
  const [error, setError] = useState('');
  const [infoOpen, setInfoOpen] = useState(false);

  useEffect(() => {
    void useGiftStore.getState().syncFromServer();
    if (Platform.OS !== 'web') return;
    const refresh = () => { void useGiftStore.getState().syncFromServer(); };
    window.addEventListener('pageshow', refresh);
    return () => window.removeEventListener('pageshow', refresh);
  }, []);

  const pay = async (coins: number) => {
    if (Platform.OS !== 'web') {
      setError('Native coin purchases will use Google Play Billing once store verification is configured.');
      return;
    }
    if (checkoutLock.current) return;
    checkoutLock.current = true;
    setBusy(true);
    setError('');
    try {
      const url = await createCoinCheckout(coins);
      if (!url) { setError('Could not start checkout. Try again.'); return; }
      window.location.assign(url);
    } catch {
      setError('Could not start checkout. Try again.');
    } finally {
      checkoutLock.current = false;
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/direct/inbox')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Buy Coins</Text>
        <View style={styles.iconButton} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingBottom: safeBottom + 28, maxWidth: contentMax, alignSelf: 'center' },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* Balance */}
        <View style={[styles.balanceCard, { backgroundColor: theme.surface }]}>
          <Text style={styles.coinsIcon}>🪙🪙</Text>
          <View style={styles.balanceText}>
            <Text style={[styles.balanceLabel, { color: theme.textMuted }]}>Balance</Text>
            <Text style={[styles.balanceValue, { color: theme.text }]}>
              {balance.toLocaleString('en-US')}{' '}
              <Text style={[styles.balanceUnit, { color: theme.textMuted }]}>coins</Text>
            </Text>
          </View>
          <Pressable
            onPress={() => setInfoOpen((open) => !open)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="What coins are for">
            <Ionicons name="information-circle-outline" size={24} color={theme.textMuted} />
          </Pressable>
        </View>

        {infoOpen ? (
          <Text style={[styles.infoText, { color: theme.textMuted }]}>
            Coins are used to support creators with gifts on Reels, Live, posts and chats. They
            never expire. Your balance updates after payment is confirmed.
          </Text>
        ) : null}

        <Text style={[styles.section, { color: theme.text }]}>Buy coins</Text>
        <Text style={[styles.sectionText, { color: theme.textMuted }]}>
          Coins are used to support creators with gifts on Reels, Live, and more.
        </Text>

        {packs.map((pack) => {
          const on = selected === pack.id;
          return (
            <Pressable
              key={pack.id}
              onPress={() => setSelected(pack.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${pack.coins} coins, ${pack.description}`}
              style={[
                styles.pack,
                {
                  backgroundColor: theme.background,
                  borderColor: on ? theme.accent : theme.border,
                },
                on && styles.packOn,
              ]}>
              <Text style={styles.packIcon}>🪙</Text>
              <View style={styles.packBody}>
                <View style={styles.packTitleRow}>
                  <Text style={[styles.packCoins, { color: theme.text }]}>
                    {pack.coins.toLocaleString('en-US')} coins
                  </Text>
                  {pack.popular ? (
                    <View style={[styles.badge, { backgroundColor: theme.heartAccent }]}>
                      <Text style={[styles.badgeText, { color: theme.onAccent }]}>
                        Most popular
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.packText, { color: theme.textMuted }]}>
                  {pack.description}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  setSelected(pack.id);
                  void pay(pack.coins);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Buy ${pack.coins} coins for $${pack.priceUSD.toFixed(2)}`}
                style={({ pressed }) => [
                  styles.priceButton,
                  {
                    backgroundColor: on ? theme.ai : theme.accent,
                    opacity: pressed || busy ? 0.8 : 1,
                  },
                ]}>
                <Text style={[styles.priceText, { color: theme.onAccent }]}>
                  ${pack.priceUSD.toFixed(2)}
                </Text>
              </Pressable>
            </Pressable>
          );
        })}

        {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

        <Text style={[styles.fineprint, { color: theme.textMuted }]}>
          {Platform.OS === 'web' ? 'Checkout opens in Stripe test mode.' : 'Coin purchases are not available on this device yet.'}
        </Text>

        {/* The free way to get coins: watch an ad. */}
        <Pressable
          onPress={() => go('/ads/watch')}
          style={styles.earnLink}
          accessibilityRole="button"
          accessibilityLabel="Earn Free Coins">
          <Text style={[styles.earnLinkText, { color: theme.textMuted }]}>Earn Free Coins</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );

}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 22, fontWeight: '700' },
  body: { paddingHorizontal: 16, paddingTop: 14, width: '100%' },

  balanceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  coinsIcon: { fontSize: 26 },
  balanceText: { flex: 1, minWidth: 0 },
  balanceLabel: { fontSize: 13 },
  balanceValue: { fontSize: 24, fontWeight: '700', marginTop: 2 },
  balanceUnit: { fontSize: 18, fontWeight: '600' },
  infoText: { fontSize: 13, lineHeight: 18, paddingTop: 10 },

  section: { fontSize: 20, fontWeight: '700', marginTop: 22 },
  sectionText: { fontSize: 13, lineHeight: 18, marginTop: 4 },

  pack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginTop: 12,
  },
  packOn: {
    shadowColor: '#7C3AED',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  packIcon: { fontSize: 28 },
  packBody: { flex: 1, minWidth: 0 },
  packTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  packCoins: { fontSize: 18, fontWeight: '700' },
  badge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { fontSize: 10, fontWeight: '700' },
  packText: { fontSize: 13, marginTop: 2 },
  priceButton: {
    minWidth: 74,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  priceText: { fontSize: 16, fontWeight: '700' },
  error: { fontSize: 13, marginTop: 10, textAlign: 'center' },

  method: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    minHeight: 52,
    paddingHorizontal: 16,
    marginTop: 10,
  },
  methodText: { flex: 1, fontSize: 15, fontWeight: '500' },

  fineprint: {
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 16,
    paddingHorizontal: 10,
  },
  earnLink: { alignItems: 'center', justifyContent: 'center', minHeight: 44, marginTop: 6 },
  earnLinkText: { fontSize: 13, textDecorationLine: 'underline' },

  successRoot: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    padding: 24,
  },
  successCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 18,
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 20,
    gap: 12,
  },
  confetti: { fontSize: 22 },
  successCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  doneButton: {
    minWidth: 140,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
});
