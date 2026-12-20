/**
 * One gift, full screen, with the unwrap moment.
 *
 * Route: /direct/t/:threadId/gift/:giftId
 * Deep links:
 *   esogram://direct/t/123/gift/456
 *   https://esogram.com/direct/t/123/gift/456
 *
 * The card scales in with sparkles, then Accept or Thank you. Accept adds the
 * gift to your collection and sends "Thank you! ❤️" to the sender.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Animated, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useGiftStore } from '@/store/giftStore';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { giftStatusColor, giftStatusLabel } from '@/data/mockGifts';
import { GiftGradient } from '@/components/dm/GiftBubble';
import { Notice, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

export default function GiftDetailRoute() {
  const params = useLocalSearchParams<{ threadId: string; giftId: string }>();
  return <GiftDetail threadId={String(params.threadId)} giftId={String(params.giftId)} />;
}

function GiftDetail({ threadId, giftId }: { threadId: string; giftId: string }) {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const gift = useGiftStore((state) => state.gifts.find((item) => item.id === giftId));
  const acceptGift = useGiftStore((state) => state.acceptGift);
  const thankGift = useGiftStore((state) => state.thankGift);
  const { notice, show } = useNotice();
  const scale = useRef(new Animated.Value(0.6)).current;
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 12, bounciness: 10 }),
      Animated.timing(fade, { toValue: 1, duration: 350, useNativeDriver: true }),
    ]).start();
  }, [scale, fade]);

  if (!gift) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Pressable onPress={() => goBack(`/direct/t/${threadId}`)} style={styles.iconButton} accessibilityLabel="Back" accessibilityRole="button">
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </Pressable>
          <Text style={[styles.title, { color: theme.text }]}>Gift</Text>
        </View>
        <Text style={{ padding: 20, color: theme.textMuted }}>This gift is gone.</Text>
      </SafeAreaView>
    );
  }

  const receiver = gift.receiverId === me;
  const mine = gift.senderId === me;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack(`/direct/t/${gift.threadId ?? threadId}`)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Gift</Text>
        <Pressable
          onPress={() =>
            void Share.share({ message: `https://esogram.com/direct/t/${gift.threadId ?? threadId}/gift/${gift.id}` })
          }
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Share gift">
          <Ionicons name="share-outline" size={22} color={theme.text} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: safeBottom + 30 }}>
        <Animated.View style={[styles.hero, { opacity: fade, transform: [{ scale }] }]}>
          <GiftGradient />
          <Text style={{ fontSize: 74 }}>{gift.emoji}</Text>
          <Text style={styles.heroName}>{gift.name}</Text>
          <Text style={styles.heroPrice}>{gift.priceCoins} 🪙</Text>
          {gift.isPremium ? <Text style={styles.premium}>PREMIUM</Text> : null}
        </Animated.View>

        {gift.message ? (
          <View style={[styles.messageBox, { backgroundColor: theme.surface }]}>
            <Text style={[styles.message, { color: theme.text }]}>“{gift.message}”</Text>
          </View>
        ) : null}

        <Text style={[styles.meta, { color: theme.textMuted }]}>
          {mine ? `To ${gift.receiverId}` : `From ${gift.senderUsername}`} ·{' '}
          {new Date(gift.createdAt).toLocaleDateString()}
        </Text>
        <View style={styles.statusRow}>
          <View style={[styles.dot, { backgroundColor: giftStatusColor(gift.status) }]} />
          <Text style={[styles.status, { color: theme.text }]}>{giftStatusLabel(gift.status)}</Text>
        </View>

        {receiver && gift.status === 'sent' ? (
          <>
            <Pressable
              onPress={() => {
                acceptGift(gift.id);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                if (gift.threadId) {
                  useDmStore.getState().send(gift.threadId, { kind: 'text', text: 'Thank you! ❤️' });
                }
                show(`You accepted ${gift.name}`);
              }}
              style={[styles.button, { backgroundColor: '#0095F6' }]}
              accessibilityRole="button"
              accessibilityLabel="Accept gift">
              <Text style={styles.buttonText}>Accept gift</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                thankGift(gift.id);
                if (gift.threadId) {
                  useDmStore.getState().send(gift.threadId, { kind: 'text', text: 'Thank you! ❤️' });
                }
                show('Thank you sent');
              }}
              style={[styles.button, { backgroundColor: theme.dmInput }]}
              accessibilityRole="button">
              <Text style={[styles.buttonText, { color: theme.text }]}>Thank you</Text>
            </Pressable>
          </>
        ) : null}

        {gift.status === 'expired' ? (
          <Text style={[styles.meta, { color: theme.textMuted }]}>Refunded to the sender after 7 days.</Text>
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
  hero: { borderRadius: 20, padding: 24, alignItems: 'center', overflow: 'hidden' },
  heroName: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', marginTop: 8 },
  heroPrice: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', marginTop: 2 },
  premium: { color: '#FFF3B0', fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginTop: 6 },
  messageBox: { borderRadius: 12, padding: 14, marginTop: 16 },
  message: { fontSize: 15, fontStyle: 'italic', textAlign: 'center' },
  meta: { fontSize: 12, marginTop: 14, textAlign: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  status: { fontSize: 13, fontWeight: '700' },
  button: { height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  buttonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
});
