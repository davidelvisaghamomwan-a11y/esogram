/**
 * Earnings and withdrawals — /gift/earnings
 *
 * The creator's own page: available balance, Withdraw, and the gifts people
 * sent. Only the account that owns it can open it from the profile menu
 * (Monetization → Earnings).
 *
 * The balance shows gift earnings. Gift rows open their details.
 * Payouts are not available yet.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useGiftStore } from '@/store/giftStore';
import { useProfileStore } from '@/store/profileStore';
import { RECEIVER_SHARE } from '@/data/mockGifts';
import { go, goBack } from '@/utils/navigation';
import { fetchCreatorEarningsSummary, type CreatorEarningsSummary } from '@/lib/api';

const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

export default function EarningsScreen() {
  const theme = useTheme();
  const { safeBottom, contentMax } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const gifts = useGiftStore((state) => state.gifts);
  const earned = useGiftStore((state) => state.earned);
  const [helpOpen, setHelpOpen] = useState(false);
  const [cashSummary, setCashSummary] = useState<CreatorEarningsSummary | null>(null);

  // GET /api/gifts/balance fills the balance on open.
  useEffect(() => {
    void useGiftStore.getState().syncFromServer();
    let active = true;
    fetchCreatorEarningsSummary()
      .then((summary) => { if (active) setCashSummary(summary); })
      .catch(() => { if (active) setCashSummary(null); });
    return () => { active = false; };
  }, []);

  const received = useMemo(
    () =>
      gifts
        .filter((gift) => gift.receiverId === me)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [gifts, me]
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/monetization')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Earnings</Text>
        <Pressable
          onPress={() => setHelpOpen(true)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="How earnings work">
          <Ionicons name="help-circle-outline" size={24} color={theme.text} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingBottom: safeBottom + 28, maxWidth: contentMax, alignSelf: 'center' },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* Balance */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.balanceRow}>
            <View style={[styles.walletCircle, { backgroundColor: theme.background }]}>
              <Ionicons name="wallet" size={26} color={theme.accent} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.balanceLabel, { color: theme.textMuted }]}>
                Gift coins
              </Text>
              <Text style={[styles.balanceValue, { color: theme.text }]}>
                {earned.toLocaleString()} coins
              </Text>
              <Text style={[styles.balanceLabel, { color: theme.textMuted, marginTop: 12 }]}>
                Cash earnings
              </Text>
              {(cashSummary?.balances?.length ? cashSummary.balances : [{ currency: 'eur', available_minor: cashSummary?.available_cents ?? 0 }]).map((balance) => (
                <Text key={balance.currency} style={[styles.balanceValue, { color: theme.text, fontSize: 24 }]}>
                  {(() => { const currency = balance.currency.toUpperCase(); const formatter = new Intl.NumberFormat(undefined, { style: 'currency', currency }); const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2; return formatter.format(balance.available_minor / (10 ** digits)); })()}
                </Text>
              ))}
              <Text style={[styles.balanceNote, { color: theme.textMuted }]}>
                {cashSummary?.message ?? 'Cash earnings are not currently available. Gift coins are not cash.'}
              </Text>
            </View>
          </View>

        </View>

        {/* Gift history */}
        <View style={styles.sectionRow}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Gift history</Text>
          <Pressable
            onPress={() => go('/gift/history')}
            accessibilityRole="button"
            accessibilityLabel="See all gifts">
            <Text style={[styles.seeAll, { color: theme.accent }]}>See all</Text>
          </Pressable>
        </View>

        {received.length === 0 ? (
          <Text style={[styles.empty, { color: theme.textMuted }]}>
            No gifts yet. Gifts people send you show here, and you keep 70% of each one.
          </Text>
        ) : (
          received.slice(0, 20).map((gift, index) => {
            const sender = users[gift.senderUsername] ?? users[gift.senderId];
            const senderAvatar =
              sender?.avatar ?? `https://i.pravatar.cc/120?u=${encodeURIComponent(gift.senderId)}`;
            // The post a gift paid for, so the creator knows what earned it.
            const source =
              gift.postType === 'video'
                ? 'Gift on video'
                : gift.postType === 'photo'
                  ? 'Gift on photo'
                  : gift.postType === 'profile'
                    ? 'Gift from profile'
                    : '';
            const avatar = gift.postThumbnail || senderAvatar;
            const creatorCoins =
              Math.round(gift.priceCoins * RECEIVER_SHARE);
            return (
              <Pressable
                key={gift.id}
                onPress={() => go(`/gift/${gift.id}`)}
                accessibilityRole="button"
                accessibilityLabel={`${gift.name} from ${gift.senderUsername}`}
                style={[
                  styles.row,
                  index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth } : null,
                  { borderTopColor: theme.border },
                ]}>
                <Image source={{ uri: avatar }} style={styles.avatar} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.giftName, { color: theme.text }]} numberOfLines={1}>
                    {gift.name}
                  </Text>
                  <Text style={[styles.giftMeta, { color: theme.textMuted }]} numberOfLines={1}>
                    from @{gift.senderUsername || gift.senderId}
                    {source ? ` · ${source}` : ''} · {dayLabel(gift.createdAt)}
                  </Text>
                </View>
                <Text style={[styles.amount, { color: theme.closeFriend }]}>
                  +{creatorCoins.toLocaleString()} coins
                </Text>
              </Pressable>
            );
          })
        )}

      </ScrollView>

      {/* How earnings work */}
      <Modal
        visible={helpOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setHelpOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setHelpOpen(false)} />
        <View style={[styles.sheet, { backgroundColor: theme.background, paddingBottom: safeBottom + 18 }]}>
          <Text style={[styles.sheetTitle, { color: theme.text }]}>How earnings work</Text>
          {[
            'People buy coins and send gifts on Reels, Live and in chats.',
            'You keep 70% of a gift. The other 30% is the app fee.',
            'Gift coins cannot be withdrawn as cash today.',
            'Creator payouts are not available yet.',
          ].map((line) => (
            <View key={line} style={styles.helpLine}>
              <View style={[styles.dot, { backgroundColor: theme.accent }]} />
              <Text style={[styles.helpText, { color: theme.textMuted }]}>{line}</Text>
            </View>
          ))}
          <Pressable
            onPress={() => setHelpOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={[styles.confirmButton, { backgroundColor: theme.surface }]}>
            <Text style={[styles.confirmText, { color: theme.text }]}>Got it</Text>
          </Pressable>
        </View>
      </Modal>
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
  body: { paddingHorizontal: 16, paddingTop: 16, width: '100%' },

  card: { borderRadius: 16, borderWidth: 1, padding: 16 },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  walletCircle: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  balanceLabel: { fontSize: 13 },
  balanceValue: { fontSize: 30, fontWeight: '700', marginTop: 2 },
  balanceNote: { fontSize: 13, marginTop: 2 },
  withdrawButton: {
    height: 52,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  withdrawText: { fontSize: 18, fontWeight: '700' },

  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 26,
    marginBottom: 6,
  },
  sectionTitle: { fontSize: 20, fontWeight: '700' },
  seeAll: { fontSize: 15, fontWeight: '500' },
  empty: { fontSize: 13, lineHeight: 19, paddingVertical: 18 },

  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#EFEFEF' },
  giftName: { fontSize: 16, fontWeight: '700' },
  giftMeta: { fontSize: 13, marginTop: 2 },
  amount: { fontSize: 17, fontWeight: '700' },

  payoutLine: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 22 },
  removeRow: { alignItems: 'center', marginTop: 10 },
  fineprint: { fontSize: 12, lineHeight: 17 },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, gap: 10 },
  sheetTitle: { fontSize: 18, fontWeight: '700' },
  sheetNote: { fontSize: 13 },
  amountField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 56,
  },
  dollar: { fontSize: 24, fontWeight: '700' },
  amountInput: { flex: 1, fontSize: 24, fontWeight: '700', paddingVertical: 0 },
  error: { fontSize: 13 },
  methodRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, padding: 14 },
  methodTitle: { fontSize: 13, fontWeight: '700' },
  methodText: { fontSize: 13, marginTop: 2 },
  confirmButton: {
    alignSelf: 'stretch',
    height: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  confirmText: { fontSize: 16, fontWeight: '700' },

  success: { alignItems: 'center', gap: 8, paddingVertical: 10 },
  successCircle: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  successTitle: { fontSize: 18, fontWeight: '700' },
  successText: { fontSize: 14, textAlign: 'center' },

  helpLine: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 7 },
  helpText: { flex: 1, fontSize: 13, lineHeight: 19 },

});
