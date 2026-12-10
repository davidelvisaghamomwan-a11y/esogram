/**
 * The gift card inside a chat.
 *
 * A gift is a pink gradient card, never a normal bubble: it is a present, not
 * text. The receiver gets Accept (blue) and Thank You (grey). Accept claims the
 * gift and writes "Thank you! ❤️" in the chat; Thank You only writes the
 * message. The sender sees "Sent Rose to Maria" and the status.
 *
 * Tapping the card opens the unwrap screen:
 *   /direct/t/:threadId/gift/:giftId
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { useGiftStore } from '@/store/giftStore';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { giftStatusColor, giftStatusLabel } from '@/data/mockGifts';
import { go } from '@/utils/navigation';

const BANDS = 24;
function mix(from: string, to: string, t: number): string {
  const parse = (value: string) => [0, 2, 4].map((index) => parseInt(value.replace('#', '').slice(index, index + 2), 16));
  const a = parse(from);
  const b = parse(to);
  return `#${[0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t).toString(16).padStart(2, '0')).join('')}`;
}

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

export function GiftBubble({ giftId }: { giftId: string }) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const gift = useGiftStore((state) => state.gifts.find((item) => item.id === giftId));
  const acceptGift = useGiftStore((state) => state.acceptGift);
  const thankGift = useGiftStore((state) => state.thankGift);
  const pop = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.spring(pop, { toValue: 1.04, useNativeDriver: true, speed: 18 }),
      Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 18 }),
    ]).start();
  }, [pop]);

  if (!gift) return null;
  const mine = gift.senderId === me;
  const receiver = gift.receiverId === me;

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
    <Animated.View style={[styles.card, { transform: [{ scale: pop }] }]}>
      <GiftGradient />
      <Pressable
        onPress={() => go(`/direct/t/${gift.threadId ?? ''}/gift/${gift.id}`)}
        accessibilityRole="button"
        accessibilityLabel={`${gift.name} gift`}>
        <View style={styles.head}>
          <Text style={styles.kicker}>{gift.isPremium ? 'PREMIUM GIFT' : 'GIFT'}</Text>
          <Ionicons name="sparkles" size={14} color="#FFF3B0" />
        </View>
        <View style={styles.imageWrap}>
          <Text style={styles.emoji}>{gift.emoji}</Text>
        </View>
        <Text style={styles.name}>
          {gift.name} {gift.emoji}
        </Text>
        <Text style={styles.price}>{gift.priceCoins} 🪙</Text>
        {gift.message ? <Text style={styles.message}>“{gift.message}”</Text> : null}
        <Text style={styles.from}>
          {mine ? `Sent to ${gift.receiverId}` : `From ${gift.senderUsername}`}
        </Text>
      </Pressable>

      {receiver && gift.status === 'sent' ? (
        <View style={styles.actions}>
          <Pressable
            onPress={() => sayThanks(true)}
            style={[styles.accept, { backgroundColor: '#0095F6' }]}
            accessibilityRole="button"
            accessibilityLabel="Accept gift">
            <Text style={styles.acceptText}>Accept</Text>
          </Pressable>
          <Pressable
            onPress={() => sayThanks(false)}
            style={[styles.thanks, { backgroundColor: 'rgba(255,255,255,0.9)' }]}
            accessibilityRole="button"
            accessibilityLabel="Thank you">
            <Text style={styles.thanksText}>Thank you</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.statusRow}>
          <View style={[styles.statusDot, { backgroundColor: giftStatusColor(gift.status) }]} />
          <Text style={styles.statusText}>
            {gift.status === 'sent' && receiver ? 'Waiting for you' : giftStatusLabel(gift.status)}
          </Text>
        </View>
      )}

      {gift.status === 'expired' ? (
        <Text style={styles.expired}>Gift expired · coins refunded</Text>
      ) : null}
      {receiver && gift.status !== 'sent' ? (
        <Text style={[styles.thanksNote, { color: theme.textMuted }]}>Added to your gifts</Text>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { width: 240, borderRadius: 16, padding: 12, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kicker: { color: 'rgba(255,255,255,0.9)', fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  imageWrap: { alignSelf: 'center', marginTop: 6, width: 80, height: 80, borderRadius: 40, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 44 },
  name: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', textAlign: 'center', marginTop: 8 },
  price: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 2 },
  message: { color: 'rgba(255,255,255,0.95)', fontSize: 13, fontStyle: 'italic', textAlign: 'center', marginTop: 6 },
  from: { color: 'rgba(255,255,255,0.85)', fontSize: 12, textAlign: 'center', marginTop: 6 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  accept: { flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  acceptText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  thanks: { flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  thanksText: { color: '#000000', fontWeight: '700', fontSize: 14 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, justifyContent: 'center' },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  expired: { color: '#FFFFFF', fontSize: 11, textAlign: 'center', marginTop: 4, opacity: 0.9 },
  thanksNote: { fontSize: 11, textAlign: 'center', marginTop: 4 },
});
