/**
 * Earnings and withdrawals — /gift/earnings
 *
 * The creator's own page: available balance, Withdraw, and the gifts people
 * sent. Only the account that owns it can open it from the profile menu
 * (Monetization → Earnings).
 *
 * The balance shows the server-backed Reel creator ledger. Gift rows open their details.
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
import { fetchCreatorEarnings, withdrawCreatorEarnings, type CreatorEarnings } from '@/lib/api';
import { useNotificationStore } from '@/store/notificationStore';
import { go, goBack } from '@/utils/navigation';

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
  const [helpOpen, setHelpOpen] = useState(false);
  const [creatorData, setCreatorData] = useState<CreatorEarnings | null>(null);
  const [withdrawLoading, setWithdrawLoading] = useState(false);

  // Load gift history and the authoritative Reel earnings ledger from D1.
  useEffect(() => {
    void useGiftStore.getState().syncFromServer();
    void fetchCreatorEarnings().then(setCreatorData).catch(() => setCreatorData(null));
  }, []);

  const availableCents = creatorData?.available_cents ?? 0;
  const pendingCents = creatorData?.pending_cents ?? 0;
  const minimumCents = creatorData?.minimum_payout_cents ?? 1000;
  const cashByGiftId = useMemo(() => {
    const entries: [string, number][] = (creatorData?.earnings ?? []).map((earning) => [
      earning.gift_send_id,
      earning.creator_usd_cents,
    ]);
    return new Map<string, number>(entries);
  }, [creatorData]);
  const formatUsd = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

  const requestWithdrawal = async () => {
    if (!creatorData?.payout_account_connected || !creatorData.payouts_enabled) {
      go('/creator-studio');
      return;
    }
    if (availableCents < minimumCents || withdrawLoading) return;
    setWithdrawLoading(true);
    try {
      const result = await withdrawCreatorEarnings();
      useNotificationStore.getState().flash(
        result.status === 'transferred'
          ? 'Your creator transfer was sent to Stripe. Bank payout follows your Stripe schedule.'
          : 'Your payout is processing. The amount is safely reserved while Stripe confirms it.'
      );
      setCreatorData(await fetchCreatorEarnings());
    } catch (error) {
      useNotificationStore.getState().flash(error instanceof Error ? error.message : 'Could not request your payout.');
      void fetchCreatorEarnings().then(setCreatorData).catch(() => {});
    } finally {
      setWithdrawLoading(false);
    }
  };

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
                Available Reel earnings
              </Text>
              <Text style={[styles.balanceValue, { color: theme.text }]}>
                {formatUsd(availableCents)}
              </Text>
              <Text style={[styles.balanceNote, { color: theme.textMuted }]}>
                Pending {formatUsd(pendingCents)} · Lifetime {formatUsd(creatorData?.lifetime_earned_cents ?? 0)}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={requestWithdrawal}
            disabled={withdrawLoading || Boolean(creatorData?.payout_account_connected && creatorData?.payouts_enabled && availableCents < minimumCents)}
            style={[styles.withdrawButton, { borderColor: theme.accent, opacity: withdrawLoading ? 0.6 : 1 }]}>
            <Text style={[styles.withdrawText, { color: theme.accent }]}>
              {withdrawLoading
                ? 'Processing…'
                : !creatorData?.payout_account_connected
                  ? 'Connect Stripe'
                  : !creatorData.payouts_enabled
                    ? 'Complete Stripe verification'
                    : availableCents < minimumCents
                      ? `Minimum ${formatUsd(minimumCents)} to withdraw`
                      : `Withdraw ${formatUsd(availableCents)}`}
            </Text>
          </Pressable>
          <Text style={[styles.balanceNote, { color: theme.textMuted, marginTop: 10 }]}>
            Only purchased coins used for Reel gifts generate cash earnings: creators receive 70%, after a 7-day safety hold. Bonus and reward points are not withdrawable.
          </Text>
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
                ? 'Gift on Reel'
                : gift.postType === 'photo'
                  ? 'Gift on photo'
                  : gift.postType === 'profile'
                    ? 'Gift from profile'
                    : '';
            const avatar = gift.postThumbnail || senderAvatar;
            const cashCents = cashByGiftId.get(gift.id);
            const bonusCoins = gift.liveId ? Math.floor(gift.priceCoins * 0.8) : 0;
            const amountLabel = cashCents !== undefined
              ? '+' + String.fromCharCode(36) + (cashCents / 100).toFixed(2)
              : bonusCoins > 0 ? `+${bonusCoins.toLocaleString()} bonus coins` : 'No cash share';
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
                  +{cashEarning ? `${(cashCents / 100).toFixed(2)}` : bonusCoins > 0 ? `+${bonusCoins.toLocaleString()} bonus coins` : 'No cash share'}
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
            'Reel creators receive 70% of each gift value; Esogram keeps 30%.',
            'Earnings are held for 7 days before they become withdrawable.',
            'Connect a verified Stripe account to withdraw. Stripe sends bank payouts on the connected account schedule.',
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
 + (cashCents / 100).toFixed(2)
              : bonusCoins > 0 ? `+${bonusCoins.toLocaleString()} bonus coins` : 'No cash share';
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
                  +{cashEarning ? `${(cashCents / 100).toFixed(2)}` : bonusCoins > 0 ? `+${bonusCoins.toLocaleString()} bonus coins` : 'No cash share'}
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
            'Reel creators receive 70% of each gift value; Esogram keeps 30%.',
            'Earnings are held for 7 days before they become withdrawable.',
            'Connect a verified Stripe account to withdraw. Stripe sends bank payouts on the connected account schedule.',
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
