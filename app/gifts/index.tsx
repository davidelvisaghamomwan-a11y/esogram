/**
 * Gifts — /gifts (instaclone://gifts)
 *
 * Coin balance, buy coins, creator earnings and the history of gifts. The live
 * gifts screen and reels use the same store, so a sent Rose shows here at once.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { COIN_PACKS, GIFTS } from '@/lib/mockAll';
import { useSubscriptionStore } from '@/store/subscriptionStore';
import { go, goBack } from '@/utils/navigation';

export default function GiftsScreen() {
  const theme = useTheme();
  const coins = useSubscriptionStore((state) => state.coins);
  const earnings = useSubscriptionStore((state) => state.earnings);
  const history = useSubscriptionStore((state) => state.history);
  const buyCoins = useSubscriptionStore((state) => state.buyCoins);
  const withdraw = useSubscriptionStore((state) => state.withdraw);
  const hydrate = useSubscriptionStore((state) => state.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/live')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Gifts</Text>
        <View style={styles.icon} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={[styles.balance, { backgroundColor: '#FFF6E5', borderColor: '#F1DFC0' }]}>
          <View>
            <Text style={styles.balanceLabel}>Coins</Text>
            <Text style={styles.balanceValue}>{coins}</Text>
          </View>
          <Ionicons name="cash" size={34} color="#C8A24A" />
        </View>

        <Text style={[styles.section, { color: theme.text }]}>Buy coins</Text>
        <View style={styles.packs}>
          {COIN_PACKS.map((pack) => (
            <Pressable
              key={pack.coins}
              onPress={() => {
                buyCoins(pack.coins);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              }}
              style={[styles.pack, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`Buy ${pack.coins} coins for ${pack.price}`}>
              <Text style={[styles.packCoins, { color: theme.text }]}>{pack.coins}</Text>
              <Text style={[styles.packLabel, { color: theme.textMuted }]}>coins</Text>
              <Text style={[styles.packPrice, { color: theme.accent }]}>{pack.price}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={[styles.section, { color: theme.text }]}>Gifts</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {GIFTS.map((gift) => (
            <View key={gift.id} style={[styles.gift, { borderColor: theme.border }]}>
              <Text style={styles.giftEmoji}>{gift.emoji}</Text>
              <Text style={[styles.giftName, { color: theme.text }]}>{gift.name}</Text>
              <Text style={[styles.giftPrice, { color: theme.textMuted }]}>{gift.coins} coins</Text>
            </View>
          ))}
        </ScrollView>

        <Text style={[styles.section, { color: theme.text }]}>Creator earnings</Text>
        <View style={[styles.earnings, { borderColor: theme.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.earningsValue, { color: theme.text }]}>${earnings.toFixed(2)}</Text>
            <Text style={[styles.earningsLabel, { color: theme.textMuted }]}>Available to withdraw</Text>
          </View>
          <Pressable
            onPress={() =>
              Alert.alert('Withdraw earnings?', 'Choose where to send the money.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Bank', onPress: () => withdraw('bank') },
                { text: 'PayPal', onPress: () => withdraw('paypal') },
              ])
            }
            style={styles.withdraw}
            accessibilityRole="button">
            <Text style={styles.withdrawText}>Withdraw</Text>
          </Pressable>
        </View>

        <Text style={[styles.section, { color: theme.text }]}>Gift history</Text>
        {history.length === 0 ? (
          <Text style={[styles.empty, { color: theme.textMuted }]}>No gifts yet. Send one from a live or a reel.</Text>
        ) : (
          history.map((item) => {
            const gift = GIFTS.find((row) => row.id === item.giftId);
            return (
              <View key={item.id} style={[styles.historyRow, { borderBottomColor: theme.border }]}>
                <Text style={styles.historyEmoji}>{gift?.emoji ?? '🎁'}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.historyTitle, { color: theme.text }]}>
                    {gift?.name ?? 'Gift'} to @{item.to}
                  </Text>
                  <Text style={[styles.historyMeta, { color: theme.textMuted }]}>
                    {new Date(item.at).toLocaleString()} · {item.context}
                  </Text>
                </View>
                <Text style={[styles.historyCoins, { color: theme.textMuted }]}>−{gift?.coins ?? 0}</Text>
              </View>
            );
          })
        )}

        <Pressable onPress={() => go('/live')} style={styles.link} accessibilityRole="button">
          <Text style={[styles.linkText, { color: theme.accent }]}>Go to Live</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  balance: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18, borderRadius: 14, borderWidth: 1 },
  balanceLabel: { fontSize: 13, color: '#8A6A2F', fontWeight: '600' },
  balanceValue: { fontSize: 32, fontWeight: '700', color: '#000000' },
  section: { fontSize: 16, fontWeight: '700', marginTop: 22, marginBottom: 10 },
  packs: { flexDirection: 'row', gap: 8 },
  pack: { flex: 1, borderWidth: 1, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  packCoins: { fontSize: 20, fontWeight: '700' },
  packLabel: { fontSize: 11, marginTop: 1 },
  packPrice: { fontSize: 12, fontWeight: '700', marginTop: 6 },
  gift: { width: 96, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 10, alignItems: 'center' },
  giftEmoji: { fontSize: 26 },
  giftName: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  giftPrice: { fontSize: 10, marginTop: 1 },
  earnings: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 14 },
  earningsValue: { fontSize: 22, fontWeight: '700' },
  earningsLabel: { fontSize: 12, marginTop: 2 },
  withdraw: { backgroundColor: '#0095F6', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8 },
  withdrawText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  historyEmoji: { fontSize: 22 },
  historyTitle: { fontSize: 13, fontWeight: '600' },
  historyMeta: { fontSize: 11, marginTop: 2 },
  historyCoins: { fontSize: 12, fontWeight: '700' },
  empty: { fontSize: 13, paddingVertical: 10 },
  link: { alignItems: 'center', paddingTop: 22 },
  linkText: { fontSize: 14, fontWeight: '600' },
});
