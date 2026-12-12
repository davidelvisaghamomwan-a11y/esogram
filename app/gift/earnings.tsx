/**
 * Earnings and withdrawals — /gift/earnings
 *
 * The creator's own page: available balance, Withdraw, and the gifts people
 * sent. Only the account that owns it can open it from the profile menu
 * (Monetization → Earnings).
 *
 * The balance is gift earnings in coins; one coin is one cent, so 12,450 coins
 * read as $124.50. A withdrawal takes dollars off that balance and adds a
 * pending row in `earningsStore`. A payout provider sends the money and marks
 * the row completed; this build stops at "pending".
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useGiftStore } from '@/store/giftStore';
import { useProfileStore } from '@/store/profileStore';
import { MIN_WITHDRAWAL, useEarningsStore } from '@/store/earningsStore';
import { confirm } from '@/utils/confirm';
import { COIN_VALUE_USD, RECEIVER_SHARE, type Gift } from '@/data/mockGifts';
import { go, goBack } from '@/utils/navigation';

const money = (usd: number) => `$${usd.toFixed(2)}`;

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
  const withdraw = useGiftStore((state) => state.withdraw);
  const payoutMethod = useEarningsStore((state) => state.payoutMethod);
  const setPayoutMethod = useEarningsStore((state) => state.setPayoutMethod);
  const requestWithdrawal = useEarningsStore((state) => state.requestWithdrawal);

  const [helpOpen, setHelpOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const [detail, setDetail] = useState<Gift | null>(null);

  // GET /api/gifts/balance fills the balance on open.
  useEffect(() => {
    void useGiftStore.getState().syncFromServer();
  }, []);

  const availableUSD = (earned * COIN_VALUE_USD);
  const received = useMemo(
    () =>
      gifts
        .filter((gift) => gift.receiverId === me)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [gifts, me]
  );

  // No payout method, no payout: the button sends the creator to add one first.
  const openWithdraw = () => {
    if (!payoutMethod) {
      go('/gift/payout');
      return;
    }
    setAmount(availableUSD > 0 ? availableUSD.toFixed(2) : '');
    setError('');
    setDone(null);
    setWithdrawOpen(true);
  };

  const removePayoutMethod = async () => {
    const ok = await confirm({
      title: 'Remove payout method?',
      message: 'You cannot withdraw your earnings until you add a new one.',
      confirmLabel: 'Remove',
    });
    if (ok) setPayoutMethod(null);
  };

  const confirmWithdraw = async () => {
    const value = Math.round(Number(amount.replace(',', '.')) * 100) / 100;
    if (!Number.isFinite(value) || value <= 0) {
      setError('Enter an amount');
      return;
    }
    if (value < MIN_WITHDRAWAL) {
      setError(`Minimum withdrawal is $${MIN_WITHDRAWAL}`);
      return;
    }
    if (value > availableUSD + 1e-9) {
      setError('Amount is more than your balance');
      return;
    }
    setError('');
    setSending(true);
    // The payout request goes out here; the app shows the two-second wait
    // while the payout provider accepts it.
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const row = requestWithdrawal(value, availableUSD);
    if (!row) {
      setSending(false);
      setError('Payment failed, please try again.');
      return;
    }
    withdraw(Math.round(value / COIN_VALUE_USD));
    setSending(false);
    setDone(value);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const payoutLine = payoutMethod
    ? payoutMethod.kind === 'paypal'
      ? `PayPal ${payoutMethod.paypalEmail ?? ''}`.trim()
      : `${payoutMethod.label} ending in •••• ${payoutMethod.last4 ?? '----'}`
    : 'No payout method yet';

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
                Available balance
              </Text>
              <Text style={[styles.balanceValue, { color: theme.text }]}>
                {money(availableUSD)}
              </Text>
              <Text style={[styles.balanceNote, { color: theme.textMuted }]}>
                Available to withdraw · Updated just now
              </Text>
            </View>
          </View>
          <Pressable
            onPress={openWithdraw}
            accessibilityRole="button"
            accessibilityLabel={payoutMethod ? 'Withdraw' : 'Add payout method first'}
            style={({ pressed }) => [
              styles.withdrawButton,
              {
                backgroundColor: payoutMethod ? theme.accent : theme.surface,
                borderColor: payoutMethod ? theme.accent : theme.border,
                opacity: pressed ? 0.85 : 1,
              },
            ]}>
            <Text
              style={[
                styles.withdrawText,
                { color: payoutMethod ? theme.onAccent : theme.textMuted },
              ]}>
              {payoutMethod ? 'Withdraw' : 'Add payout method first'}
            </Text>
          </Pressable>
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
            const avatar =
              sender?.avatar ?? `https://i.pravatar.cc/120?u=${encodeURIComponent(gift.senderId)}`;
            const creatorUSD =
              gift.priceCoins * RECEIVER_SHARE * COIN_VALUE_USD;
            return (
              <Pressable
                key={gift.id}
                onPress={() => setDetail(gift)}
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
                    from @{gift.senderUsername || gift.senderId} · {dayLabel(gift.createdAt)}
                  </Text>
                </View>
                <Text style={[styles.amount, { color: theme.closeFriend }]}>
                  +{money(creatorUSD)}
                </Text>
              </Pressable>
            );
          })
        )}

        <View style={styles.payoutLine}>
          <Text style={[styles.fineprint, { color: theme.textMuted }]}>
            {payoutMethod
              ? payoutMethod.kind === 'paypal'
                ? `Payouts are sent to ${payoutMethod.paypalEmail ?? 'PayPal'} · `
                : `Payouts are sent to •••• ${payoutMethod.last4 ?? '----'} · `
              : 'No payout method yet · '}
          </Text>
          <Pressable
            onPress={() => go('/gift/payout')}
            accessibilityRole="button"
            accessibilityLabel="Change payout method">
            <Text style={[styles.fineprint, { color: theme.accent }]}>
              {payoutMethod ? 'Edit' : 'Add payout method'}
            </Text>
          </Pressable>
        </View>
        {payoutMethod ? (
          <Pressable
            onPress={() => void removePayoutMethod()}
            accessibilityRole="button"
            accessibilityLabel="Remove payout method"
            style={styles.removeRow}>
            <Text style={[styles.fineprint, { color: theme.danger }]}>Remove payout method</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      {/* Withdraw sheet */}
      <Modal
        visible={withdrawOpen}
        transparent
        animationType="slide"
        onRequestClose={() => (sending ? undefined : setWithdrawOpen(false))}>
        <Pressable
          style={styles.backdrop}
          onPress={() => (sending || done !== null ? undefined : setWithdrawOpen(false))}
        />
        <View style={[styles.sheet, { backgroundColor: theme.background, paddingBottom: safeBottom + 18 }]}>
          {done !== null ? (
            <View style={styles.success}>
              <View style={[styles.successCircle, { backgroundColor: theme.accent }]}>
                <Ionicons name="checkmark" size={30} color={theme.onAccent} />
              </View>
              <Text style={[styles.successTitle, { color: theme.text }]}>Withdrawal requested</Text>
              <Text style={[styles.successText, { color: theme.textMuted }]}>
                {money(done)} will arrive in 2 to 5 business days.
              </Text>
              <Pressable
                onPress={() => setWithdrawOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Done"
                style={[styles.confirmButton, { backgroundColor: theme.accent }]}>
                <Text style={[styles.confirmText, { color: theme.onAccent }]}>Done</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <Text style={[styles.sheetTitle, { color: theme.text }]}>
                How much do you want to withdraw?
              </Text>
              <Text style={[styles.sheetNote, { color: theme.textMuted }]}>
                {money(availableUSD)} available
              </Text>
              <View
                style={[
                  styles.amountField,
                  { backgroundColor: theme.surface, borderColor: error ? theme.danger : theme.border },
                ]}>
                <Text style={[styles.dollar, { color: theme.text }]}>$</Text>
                <TextInput
                  value={amount}
                  onChangeText={(text) => {
                    setAmount(text);
                    setError('');
                  }}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.amountInput, { color: theme.text }]}
                  accessibilityLabel="Withdraw amount"
                  editable={!sending}
                />
              </View>
              {error ? (
                <Text style={[styles.error, { color: theme.danger }]}>{error}</Text>
              ) : null}

              <View style={[styles.methodRow, { backgroundColor: theme.surface }]}>
                <Ionicons name="business-outline" size={20} color={theme.text} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.methodTitle, { color: theme.text }]}>Payout method</Text>
                  <Text style={[styles.methodText, { color: theme.textMuted }]}>
                    {payoutLine}
                  </Text>
                </View>
                {!payoutMethod ? (
                  <Pressable
                    onPress={() => {
                      setWithdrawOpen(false);
                      go('/gift/payout');
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Add payout method">
                    <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '700' }}>Add</Text>
                  </Pressable>
                ) : null}
              </View>

              <Pressable
                onPress={() => void confirmWithdraw()}
                disabled={sending}
                accessibilityRole="button"
                accessibilityLabel="Confirm withdrawal"
                style={[
                  styles.confirmButton,
                  { backgroundColor: theme.accent, opacity: sending ? 0.8 : 1 },
                ]}>
                {sending ? (
                  <ActivityIndicator color={theme.onAccent} />
                ) : (
                  <Text style={[styles.confirmText, { color: theme.onAccent }]}>
                    Confirm Withdraw
                  </Text>
                )}
              </Pressable>
            </>
          )}
        </View>
      </Modal>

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
            'Coins become money: 100 coins is $1.00.',
            `You can withdraw $${MIN_WITHDRAWAL} or more to your payout account.`,
            'A payout arrives in 2 to 5 business days.',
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

      {/* Gift detail */}
      <Modal
        visible={Boolean(detail)}
        transparent
        animationType="slide"
        onRequestClose={() => setDetail(null)}>
        <Pressable style={styles.backdrop} onPress={() => setDetail(null)} />
        <View style={[styles.sheet, { backgroundColor: theme.background, paddingBottom: safeBottom + 18 }]}>
          {detail ? (
            <>
              <Text style={styles.detailEmoji}>{detail.emoji}</Text>
              <Text style={[styles.detailName, { color: theme.text }]}>{detail.name}</Text>
              <Text style={[styles.detailLine, { color: theme.textMuted }]}>
                from @{detail.senderUsername || detail.senderId}
              </Text>
              <Text style={[styles.detailLine, { color: theme.textMuted }]}>
                {detail.liveId
                  ? 'Sent in a Live'
                  : detail.postId
                    ? 'Sent on a Reel'
                    : 'Sent in a chat'}
              </Text>
              <Text style={[styles.detailLine, { color: theme.textMuted }]}>
                {new Date(detail.createdAt).toLocaleString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </Text>
              <Text style={[styles.detailAmount, { color: theme.closeFriend }]}>
                You earned{' '}
                {money(detail.priceCoins * RECEIVER_SHARE * COIN_VALUE_USD)}
              </Text>
              <Text style={[styles.detailFine, { color: theme.textMuted }]}>
                70% of {money(detail.priceCoins * COIN_VALUE_USD)} · app fee{' '}
                {money(detail.priceCoins * (1 - RECEIVER_SHARE) * COIN_VALUE_USD)}
              </Text>
              <Pressable
                onPress={() => setDetail(null)}
                accessibilityRole="button"
                accessibilityLabel="Close gift"
                style={[styles.confirmButton, { backgroundColor: theme.surface }]}>
                <Text style={[styles.confirmText, { color: theme.text }]}>Close</Text>
              </Pressable>
            </>
          ) : null}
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

  detailEmoji: { fontSize: 56, textAlign: 'center' },
  detailName: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  detailLine: { fontSize: 13, textAlign: 'center' },
  detailAmount: { fontSize: 18, fontWeight: '700', textAlign: 'center', marginTop: 4 },
  detailFine: { fontSize: 12, textAlign: 'center' },
});
