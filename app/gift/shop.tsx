/**
 * Buy Coins — /gift/shop
 *
 * Deep links: esogram://gift/shop, https://esogram.app/gift/shop
 *
 * Balance at the top, then four coin packs and two payment methods. A pack is
 * chosen by tapping the card; the blue price button pays for the chosen pack.
 *
 * Billing is not connected in this build: `buyCoins` adds the coins to the
 * device wallet, which is the mock purchase the other gift screens use. A real
 * store purchase (product ids coins_100 … coins_5000) plugs in at the same call.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { COIN_PACKS } from '@/data/mockGifts';
import { useGiftStore } from '@/store/giftStore';
import { goBack } from '@/utils/navigation';

type PaymentMethod = 'apple' | 'google';

export default function BuyCoinsScreen() {
  const theme = useTheme();
  const { safeBottom, contentMax } = useLayout();
  const balance = useGiftStore((state) => state.balance);
  const buyCoins = useGiftStore((state) => state.buyCoins);

  const packs = COIN_PACKS;
  const [selected, setSelected] = useState(packs[1].id);
  const [method, setMethod] = useState<PaymentMethod>(
    Platform.OS === 'android' ? 'google' : 'apple'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState<number | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  // GET /api/gifts/balance fills the wallet on open.
  useEffect(() => {
    void useGiftStore.getState().syncFromServer();
  }, []);

  const selectedPack = useMemo(
    () => packs.find((pack) => pack.id === selected) ?? packs[1],
    [packs, selected]
  );

  const pay = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    // The store sheet would open here (Apple Pay or Google Pay); the mock
    // payment settles at once and adds the pack to the wallet.
    const done = await buyCoins(selectedPack.coins);
    setBusy(false);
    if (!done) {
      setError('Payment failed, please try again.');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setAdded(selectedPack.coins);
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
            never expire, and a coin pack is added to your balance as soon as the payment
            finishes.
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
                  if (pack.id === selected) void pay();
                  else void buyPicked(pack.id);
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

        <Text style={[styles.section, { color: theme.text }]}>Payment methods</Text>

        <PaymentRow
          label="Apple Pay"
          icon="logo-apple"
          selected={method === 'apple'}
          onPress={() => setMethod('apple')}
        />
        <PaymentRow
          label="Google Pay"
          icon="logo-google"
          selected={method === 'google'}
          onPress={() => setMethod('google')}
        />

        <Text style={[styles.fineprint, { color: theme.textMuted }]}>
          Purchases are billed to your Apple or Google account. Coins are non-refundable. Terms &
          Privacy.
        </Text>
      </ScrollView>

      {/* Success: the coins landed and the balance above already moved. */}
      {added !== null ? (
        <View style={styles.successRoot}>
          <View style={[styles.successCard, { backgroundColor: theme.background }]}>
            <Text style={styles.confetti}>🎉✨🎊</Text>
            <View style={[styles.successCircle, { backgroundColor: theme.accent }]}>
              <Ionicons name="checkmark" size={34} color={theme.onAccent} />
            </View>
            <Text style={[styles.successTitle, { color: theme.text }]}>
              {added.toLocaleString('en-US')} coins added to your balance
            </Text>
            <Pressable
              onPress={() => {
                setAdded(null);
                goBack('/direct/inbox');
              }}
              accessibilityRole="button"
              accessibilityLabel="Done"
              style={[styles.doneButton, { backgroundColor: theme.accent }]}>
              <Text style={[styles.priceText, { color: theme.onAccent }]}>Done</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );

  /** A price button on a pack that is not chosen yet picks it, then pays. */
  async function buyPicked(id: string) {
    setSelected(id);
    const pack = COIN_PACKS.find((item) => item.id === id);
    if (!pack) return;
    setBusy(true);
    setError('');
    const done = await buyCoins(pack.coins);
    setBusy(false);
    if (!done) {
      setError('Payment failed, please try again.');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setAdded(pack.coins);
  }
}

function PaymentRow({
  label,
  icon,
  selected,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={[
        styles.method,
        {
          backgroundColor: theme.surface,
          borderColor: selected ? theme.accent : theme.surface,
        },
      ]}>
      <Ionicons name={icon} size={22} color={theme.text} />
      <Text style={[styles.methodText, { color: theme.text }]}>{label}</Text>
      {selected ? (
        <Ionicons name="checkmark-circle" size={20} color={theme.accent} />
      ) : (
        <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
      )}
    </Pressable>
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
