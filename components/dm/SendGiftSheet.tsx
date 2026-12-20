/**
 * "Send Gift" sheet inside a chat.
 *
 * Four gifts in two columns, the coin balance at the top, a short message, and
 * one big Send Gift button. A gift card that is chosen gets a blue edge and a
 * blue tick. A send asks once, then writes a gift message in the chat.
 *
 * Not enough coins opens the Buy Coins view in the same sheet. Web checkout
 * uses Stripe test mode; native store billing is not available yet.
 * Every colour comes from `useTheme()`.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import {
  COIN_PACKS,
  SEND_GIFT_ITEMS,
  type GiftItem,
} from '@/data/mockGifts';
import { useGiftStore } from '@/store/giftStore';
import { createCoinCheckout } from '@/lib/giftApi';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { go } from '@/utils/navigation';

export function SendGiftSheet({
  visible,
  threadId,
  receiver,
  receiverName,
  onClose,
  onNotice,
}: {
  visible: boolean;
  threadId: string;
  /** Username of the person who gets the gift. */
  receiver: string;
  receiverName: string;
  onClose: () => void;
  onNotice: (message: string) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const me = useProfileStore((state) => state.me);
  const balance = useGiftStore((state) => state.balance);
  const sendGift = useGiftStore((state) => state.sendGift);

  const [selected, setSelected] = useState<GiftItem>(SEND_GIFT_ITEMS[2]);
  const [message, setMessage] = useState('');
  const [stage, setStage] = useState<'gifts' | 'coins'>('gifts');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const checkoutLock = useRef(false);

  // Each open starts on the gifts, with nothing typed.
  useEffect(() => {
    if (visible) return;
    setStage('gifts');
    setConfirm(false);
    setMessage('');
  }, [visible]);

  const coins = selected.priceCoins;

  const askSend = () => {
    if (balance < coins) {
      setStage('coins');
      return;
    }
    setConfirm(true);
  };

  const doSend = () => {
    if (busy) return;
    setBusy(true);
    const gift = sendGift({
      item: selected,
      senderId: me,
      receiverId: receiver,
      message,
      threadId,
    });
    if (!gift) {
      // The balance moved while the sheet was open.
      setBusy(false);
      setConfirm(false);
      setStage('coins');
      return;
    }
    useDmStore.getState().send(threadId, { kind: 'gift', interactionId: gift.id });
    onNotice(`You sent ${selected.name} to ${receiverName}`);
    setBusy(false);
    setConfirm(false);
    setMessage('');
    onClose();
  };

  const buy = async (pack: number) => {
    if (Platform.OS !== 'web') {
      onNotice('Coin purchases are not available on this device yet.');
      return;
    }
    if (checkoutLock.current) return;
    checkoutLock.current = true;
    setBusy(true);
    try {
      const url = await createCoinCheckout(pack);
      if (!url) { onNotice('Could not start checkout. Try again.'); return; }
      window.location.assign(url);
    } catch {
      onNotice('Could not start checkout. Try again.');
    } finally {
      checkoutLock.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel="Close gift sheet"
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.background,
              borderColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 14),
            },
          ]}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />

          {stage === 'gifts' ? (
            <>
              <Text style={[styles.title, { color: theme.text }]}>Send Gift</Text>
              <Text style={[styles.lead, { color: theme.textMuted }]}>
                Send {receiverName} a gift to show your appreciation
              </Text>

              <View style={styles.balanceRow}>
                <Text style={styles.coin}>🪙</Text>
                <Text style={[styles.balanceText, { color: theme.text }]}>
                  Your balance: {balance.toLocaleString('en-US')} coins
                </Text>
              </View>

              <ScrollView
                contentContainerStyle={styles.gifts}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled">
                {SEND_GIFT_ITEMS.map((item) => {
                  const on = selected.id === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => setSelected(item)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${item.name}, ${item.priceCoins} coins`}
                      style={({ pressed }) => [
                        styles.card,
                        {
                          borderColor: on ? theme.accent : theme.border,
                          backgroundColor: theme.background,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}>
                      {on ? (
                        <View style={[styles.check, { backgroundColor: theme.accent }]}>
                          <Ionicons name="checkmark" size={13} color={theme.onAccent} />
                        </View>
                      ) : null}
                      <Text style={styles.emoji}>{item.emoji}</Text>
                      <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={[styles.price, { color: theme.textMuted }]} numberOfLines={1}>
                        {item.priceCoins} coins · ${item.priceUSD.toFixed(2)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <View
                style={[
                  styles.messageBox,
                  { borderColor: theme.border, backgroundColor: theme.surface },
                ]}>
                <TextInput
                  value={message}
                  onChangeText={setMessage}
                  placeholder="Add a message (optional)"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.messageInput, { color: theme.text }]}
                  maxLength={80}
                  accessibilityLabel="Gift message"
                />
              </View>

              <Pressable
                onPress={askSend}
                accessibilityRole="button"
                accessibilityLabel={`Send Gift, ${coins} coins`}
                style={({ pressed }) => [
                  styles.sendButton,
                  { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
                ]}>
                <Text style={[styles.sendText, { color: theme.onAccent }]}>
                  Send Gift · {coins} coins
                </Text>
              </Pressable>

              <View style={styles.fineRow}>
                <Text style={[styles.fineprint, { color: theme.textMuted }]}>
                  Gifts are purchased with coins.
                </Text>
                <Pressable
                  onPress={() => {
                    onClose();
                    go('/gift/shop');
                  }}
                  accessibilityRole="link"
                  accessibilityLabel="Learn more about coins">
                  <Text style={[styles.fineprint, { color: theme.accent }]}>Learn more</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <Text style={[styles.title, { color: theme.text }]}>Buy Coins</Text>
              <Text style={[styles.lead, { color: theme.textMuted }]}>
                You need {coins} coins for {selected.name}. Your balance:{' '}
                {balance.toLocaleString('en-US')}.
              </Text>

              <View style={styles.packs}>
                {COIN_PACKS.map((pack) => (
                  <Pressable
                    key={pack.id}
                    onPress={() => void buy(pack.coins)}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={`Buy ${pack.coins} coins for $${pack.priceUSD.toFixed(2)}`}
                    style={({ pressed }) => [
                      styles.pack,
                      { borderColor: theme.border, opacity: pressed || busy ? 0.8 : 1 },
                    ]}>
                    <Text style={styles.coin}>🪙</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.packCoins, { color: theme.text }]}>
                        {pack.coins.toLocaleString('en-US')} coins
                      </Text>
                      <Text style={[styles.packPrice, { color: theme.textMuted }]}>
                        ${pack.priceUSD.toFixed(2)}
                      </Text>
                    </View>
                    <View style={[styles.buyPill, { backgroundColor: theme.accent }]}>
                      <Text style={[styles.buyText, { color: theme.onAccent }]}>Buy</Text>
                    </View>
                  </Pressable>
                ))}
              </View>

              <Text style={[styles.fineprint, { color: theme.textMuted }]}>
                {Platform.OS === 'web' ? 'Checkout opens in Stripe test mode.' : 'Coin purchases are not available on this device yet.'}
              </Text>

              <Pressable
                onPress={() => setStage('gifts')}
                accessibilityRole="button"
                accessibilityLabel="Back to gifts"
                style={styles.backLink}>
                <Text style={[styles.backText, { color: theme.accent }]}>Back to gifts</Text>
              </Pressable>
            </>
          )}
        </View>

        {confirm ? (
          <View style={styles.confirmRoot}>
            <Pressable
              style={styles.confirmBackdrop}
              onPress={() => setConfirm(false)}
              accessibilityLabel="Cancel"
            />
            <View style={[styles.confirmCard, { backgroundColor: theme.background }]}>
              <Text style={[styles.confirmTitle, { color: theme.text }]}>
                Send {selected.name} to {receiverName} for {coins} coins?
              </Text>
              <Text style={[styles.confirmText, { color: theme.textMuted }]}>
                {coins} coins leave your balance. They get 70% of the value.
              </Text>
              <View style={[styles.confirmActions, { borderTopColor: theme.border }]}>
                <Pressable
                  onPress={() => setConfirm(false)}
                  style={styles.confirmButton}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel">
                  <Text style={[styles.confirmLabel, { color: theme.text }]}>Cancel</Text>
                </Pressable>
                <View style={[styles.dividerV, { backgroundColor: theme.border }]} />
                <Pressable
                  onPress={doSend}
                  disabled={busy}
                  style={styles.confirmButton}
                  accessibilityRole="button"
                  accessibilityLabel="Send gift">
                  <Text style={[styles.confirmLabel, { color: theme.accent, fontWeight: '700' }]}>
                    Send
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingHorizontal: 16,
  },
  handle: { alignSelf: 'center', width: 42, height: 4, borderRadius: 2, marginBottom: 12 },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  lead: { fontSize: 13, lineHeight: 18, textAlign: 'center', marginTop: 4 },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
  },
  coin: { fontSize: 15 },
  balanceText: { fontSize: 13 },
  gifts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 14,
    paddingBottom: 4,
  },
  card: {
    width: '48%',
    minHeight: 108,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    gap: 2,
  },
  check: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 32 },
  name: { fontSize: 15, fontWeight: '700', marginTop: 4 },
  price: { fontSize: 13 },
  messageBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    marginTop: 14,
    minHeight: 44,
    justifyContent: 'center',
  },
  messageInput: { fontSize: 15, paddingVertical: 10 },
  sendButton: {
    minHeight: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  sendText: { fontSize: 16, fontWeight: '700' },
  fineRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    marginTop: 10,
    flexWrap: 'wrap',
  },
  fineprint: { fontSize: 12 },
  packs: { gap: 10, paddingTop: 14 },
  pack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 14,
  },
  packCoins: { fontSize: 15, fontWeight: '700' },
  packPrice: { fontSize: 12, marginTop: 2 },
  buyPill: { borderRadius: 8, paddingHorizontal: 14, paddingVertical: 7 },
  buyText: { fontSize: 14, fontWeight: '700' },
  backLink: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 16 },
  backText: { fontSize: 14, fontWeight: '600' },

  confirmRoot: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  confirmBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  confirmCard: { width: '82%', maxWidth: 340, borderRadius: 14, overflow: 'hidden' },
  confirmTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    paddingTop: 18,
    paddingHorizontal: 18,
  },
  confirmText: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 16,
  },
  confirmActions: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, minHeight: 48 },
  confirmButton: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  confirmLabel: { fontSize: 15, fontWeight: '600' },
  dividerV: { width: StyleSheet.hairlineWidth },
});
