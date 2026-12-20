/**
 * The gift card inside a chat.
 *
 * A gift is a card, never a normal bubble: a white card with the gift on the
 * left, its name and the amount in the middle, and "View gift" at the bottom.
 * "View gift" opens the gift's own page (`/gift/:giftId`).
 *
 * A gift that is still waiting for the receiver keeps the two money actions:
 * Accept claims it and writes "Thank you! ❤️" in the chat; Thank you only
 * writes the message.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import { useGiftStore } from '@/store/giftStore';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { COIN_VALUE_USD } from '@/data/mockGifts';
import { go } from '@/utils/navigation';

const BANDS = 24;
function mix(from: string, to: string, t: number): string {
  const parse = (value: string) => [0, 2, 4].map((index) => parseInt(value.replace('#', '').slice(index, index + 2), 16));
  const a = parse(from);
  const b = parse(to);
  return `#${[0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** The pink band gradient, still used by the gift screens. */
export function GiftGradient({ from = '#FF5C8A', to = '#7C3AED' }: { from?: string; to?: string }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: BANDS }).map((_, index) => (
        <View
          key={index}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: `${(index * 100) / BANDS}%`,
            height: `${100 / BANDS + 0.8}%`,
            backgroundColor: mix(from, to, index / (BANDS - 1)),
          }}
        />
      ))}
    </View>
  );
}

/** $50, or $4.99 when the price has cents. */
function priceLabel(usd: number): string {
  return usd % 1 === 0 ? `$${usd.toFixed(0)}` : `$${usd.toFixed(2)}`;
}

export function GiftBubble({ giftId }: { giftId: string }) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const gift = useGiftStore((state) => state.gifts.find((item) => item.id === giftId));
  const acceptGift = useGiftStore((state) => state.acceptGift);
  const thankGift = useGiftStore((state) => state.thankGift);

  if (!gift) return null;
  const mine = gift.senderId === me;
  const receiver = gift.receiverId === me;
  const amount = priceLabel(gift.priceCoins * COIN_VALUE_USD);
  const sender = gift.senderUsername || gift.senderId;
  const pending = receiver && gift.status === 'sent';

  const sayThanks = (accept: boolean) => {
    if (accept) {
      acceptGift(gift.id);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else {
      thankGift(gift.id);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    if (gift.threadId) {
      useDmStore.getState().send(gift.threadId, { kind: 'text', text: 'Thank you! ❤️' });
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.top}>
        <View style={[styles.tile, { backgroundColor: theme.background }]}>
          <Text style={styles.emoji}>{gift.emoji}</Text>
          <Text style={[styles.tileHeart, { color: theme.heartAccent }]}>♥</Text>
        </View>
        <View style={styles.body}>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
            {gift.name}
          </Text>
          <Text style={[styles.meta, { color: theme.textMuted }]}>Sent a gift · {amount}</Text>
          <Text style={[styles.line, { color: theme.textMuted }]}>
            {mine
              ? `You sent ${gift.receiverId} a ${gift.name} gift for ${amount}`
              : `${sender} sent you a ${gift.name} gift for ${amount}`}
          </Text>
        </View>
      </View>

      {pending ? (
        <View style={styles.actions}>
          <Pressable
            onPress={() => sayThanks(true)}
            style={[styles.accept, { backgroundColor: theme.accent }]}
            accessibilityRole="button"
            accessibilityLabel="Accept gift">
            <Text style={[styles.acceptText, { color: theme.onAccent }]}>Accept</Text>
          </Pressable>
          <Pressable
            onPress={() => sayThanks(false)}
            style={[styles.thanks, { backgroundColor: theme.background, borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel="Thank you">
            <Text style={[styles.thanksText, { color: theme.text }]}>Thank you</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.footer}>
        <Text style={[styles.footerLabel, { color: theme.textMuted }]}>Gift</Text>
        <Ionicons name="gift-outline" size={18} color={theme.textMuted} />
        <Pressable
          onPress={() => go(`/gift/${gift.id}`)}
          accessibilityRole="button"
          accessibilityLabel={`View ${gift.name} gift`}>
          <Text style={[styles.viewGift, { color: theme.accent }]}>View gift</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: 256, borderRadius: 16, borderWidth: 1, padding: 14 },
  top: { flexDirection: 'row', gap: 12 },
  tile: {
    width: 68,
    height: 68,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 36 },
  tileHeart: { position: 'absolute', left: 8, bottom: 4, fontSize: 12 },
  body: { flex: 1, minWidth: 0 },
  name: { fontSize: 20, fontWeight: '700' },
  meta: { fontSize: 15, marginTop: 3 },
  line: { fontSize: 15, lineHeight: 20, marginTop: 8 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  accept: { flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  acceptText: { fontSize: 14, fontWeight: '700' },
  thanks: { flex: 1, height: 36, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  thanksText: { fontSize: 14, fontWeight: '700' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6, marginTop: 12 },
  footerLabel: { fontSize: 14 },
  viewGift: { fontSize: 15, fontWeight: '500' },
});
