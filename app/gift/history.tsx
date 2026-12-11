/**
 * Gift history.
 *
 * Route: /gift/history
 * Deep links: instaclone://gift/history, https://instaclone.app/gift/history
 *
 * Sent, Received and Claimed, with a balance card (balance, earned, spent) and
 * the two money actions: buy coins, withdraw creator earnings.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useGiftStore } from '@/store/giftStore';
import { useProfileStore } from '@/store/profileStore';
import {
  coinsLabel,
  giftStatusColor,
  giftStatusLabel,
  usdFromCoins,
} from '@/data/mockGifts';
import { Notice, useNotice } from '@/components/profile/ui';
import { confirm } from '@/utils/confirm';
import { go, goBack } from '@/utils/navigation';

type Tab = 'sent' | 'received' | 'claimed';

export default function GiftHistoryRoute() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const gifts = useGiftStore((state) => state.gifts);
  const balance = useGiftStore((state) => state.balance);
  const earned = useGiftStore((state) => state.earned);
  const spent = useGiftStore((state) => state.spent);
  const withdraw = useGiftStore((state) => state.withdraw);
  const { notice, show } = useNotice();
  const [tab, setTab] = useState<Tab>('sent');

  // GET /api/gifts/balance + /api/gifts/history fill the wallet on open.
  useEffect(() => {
    void useGiftStore.getState().syncFromServer();
  }, []);

  const rows = gifts.filter((gift) => {
    if (tab === 'sent') return gift.senderId === me;
    if (tab === 'received') return gift.receiverId === me;
    return gift.status === 'claimed';
  });

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/gift/shop')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Gift history</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
        <View style={[styles.balanceCard, { borderColor: theme.border }]}>
          <View style={styles.balanceRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.balanceLabel, { color: theme.textMuted }]}>Balance</Text>
              <Text style={[styles.balanceValue, { color: theme.text }]}>{coinsLabel(balance)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.balanceLabel, { color: theme.textMuted }]}>Earned</Text>
              <Text style={[styles.balanceSmall, { color: theme.text }]}>{coinsLabel(earned)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.balanceLabel, { color: theme.textMuted }]}>Spent</Text>
              <Text style={[styles.balanceSmall, { color: theme.text }]}>{coinsLabel(spent)}</Text>
            </View>
          </View>
          <View style={styles.balanceActions}>
            <Pressable onPress={() => go('/gift/shop')} style={[styles.smallButton, { backgroundColor: '#FF5C8A' }]} accessibilityRole="button">
              <Text style={styles.smallButtonText}>Buy coins</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                void confirm({
                  title: 'Withdraw earnings?',
                  message: `${coinsLabel(earned)} becomes ${usdFromCoins(earned)}. A creator payout is mock in this build.`,
                  confirmLabel: 'Withdraw',
                }).then((ok) => {
                  if (!ok) return;
                  withdraw(earned);
                  show('Withdrawal requested');
                })
              }
              style={[styles.smallButton, { backgroundColor: theme.dmInput }]}
              accessibilityRole="button">
              <Text style={[styles.smallButtonText, { color: theme.text }]}>
                Withdraw {usdFromCoins(earned)}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.tabs}>
          {(['sent', 'received', 'claimed'] as Tab[]).map((item) => (
            <Pressable
              key={item}
              onPress={() => setTab(item)}
              style={[styles.tab, tab === item ? { borderBottomColor: theme.text } : null]}
              accessibilityRole="tab"
              accessibilityLabel={`${item} gifts`}>
              <Text style={{ color: tab === item ? theme.text : theme.textMuted, fontWeight: '700', fontSize: 14, textTransform: 'capitalize' }}>
                {item}
              </Text>
            </Pressable>
          ))}
        </View>

        {rows.map((gift) => (
          <Pressable
            key={gift.id}
            onPress={() =>
              gift.threadId
                ? go(`/direct/t/${gift.threadId}/gift/${gift.id}`)
                : show(`${gift.name} · ${giftStatusLabel(gift.status)}`)
            }
            style={[styles.row, { borderBottomColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel={`${gift.name} gift`}>
            <View style={[styles.emojiWrap, { backgroundColor: gift.isPremium ? '#FFF8E1' : '#FFF0F5' }]}>
              <Text style={{ fontSize: 26 }}>{gift.emoji}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, { color: theme.text }]}>{gift.name}</Text>
              <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
                {tab === 'sent' ? `To ${gift.receiverId}` : `From ${gift.senderUsername}`} ·{' '}
                {new Date(gift.createdAt).toLocaleDateString()}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <Text style={styles.price}>{gift.priceCoins} 🪙</Text>
              <Text style={[styles.status, { color: giftStatusColor(gift.status) }]}>
                {giftStatusLabel(gift.status)}
              </Text>
            </View>
          </Pressable>
        ))}

        {!rows.length ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No gifts yet</Text>
            <Pressable onPress={() => go('/gift/shop')} style={[styles.emptyButton, { backgroundColor: '#FF5C8A' }]} accessibilityRole="button">
              <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Send a gift</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  balanceCard: { margin: 16, borderRadius: 14, borderWidth: 1, padding: 14 },
  balanceRow: { flexDirection: 'row' },
  balanceLabel: { fontSize: 11 },
  balanceValue: { fontSize: 22, fontWeight: '800' },
  balanceSmall: { fontSize: 15, fontWeight: '700' },
  balanceActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  smallButton: { flex: 1, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  smallButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#DBDBDB', marginHorizontal: 16 },
  tab: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 64, borderBottomWidth: StyleSheet.hairlineWidth },
  emojiWrap: { width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 11, marginTop: 2 },
  price: { fontSize: 12, fontWeight: '700', color: '#FF5C8A' },
  status: { fontSize: 11, fontWeight: '700' },
  empty: { alignItems: 'center', padding: 40, gap: 12 },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  emptyButton: { height: 42, borderRadius: 10, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
});
