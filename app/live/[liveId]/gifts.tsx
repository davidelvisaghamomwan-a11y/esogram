/**
 * Live gifts — /live/:liveId/gifts
 *
 * Deep link: instaclone://live/123/gifts
 *
 * The same four gifts as the sheet on the stream, on their own screen so a gift
 * can be deep-linked. A tap sends it, plays the full-screen animation and posts
 * POST /live/:id/gift, then returns to the stream.
 *
 * The gifts already sent are listed below the grid, newest first.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams } from 'expo-router';
import { GiftPicker } from '@/components/live/GiftPicker';
import { LIVE, type Gift } from '@/lib/mockLive';
import { useLiveStore } from '@/store/liveStore';
import { useProfileStore } from '@/store/profileStore';
import { goBack } from '@/utils/navigation';

export default function LiveGiftsScreen() {
  const { liveId } = useLocalSearchParams<{ liveId?: string }>();
  const session = useLiveStore((state) => state.session);
  const gifts = useLiveStore((state) => state.gifts);
  const sendGift = useLiveStore((state) => state.sendGift);
  const joinLive = useLiveStore((state) => state.joinLive);
  const me = useProfileStore((state) => state.me);
  const [burst, setBurst] = useState<Gift | null>(null);

  useEffect(() => {
    if (!session && typeof liveId === 'string') joinLive(liveId);
  }, [joinLive, liveId, session]);

  useEffect(() => {
    if (!burst) return;
    const timer = setTimeout(() => setBurst(null), 1800);
    return () => clearTimeout(timer);
  }, [burst]);

  const pick = (gift: Gift) => {
    if (!session) return;
    const item = sendGift(gift.id);
    if (!item) return;
    setBurst(gift);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const isHost = session?.hostUsername === me;

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            onPress={() => goBack(`/live/${liveId ?? ''}`)}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Back to the live">
            <Ionicons name="chevron-down" size={24} color={LIVE.text} />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text style={styles.title}>Gifts</Text>
            <Text style={styles.subtitle}>
              {session ? `@${session.hostUsername}` : 'Live ended'}
            </Text>
          </View>
          <View style={styles.iconButton} />
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          {session ? (
            <>
              <GiftPicker balance={120} onSelect={pick} disabled={isHost} />
              <Text style={styles.note}>
                {isHost
                  ? 'You are the host. Gifts from viewers arrive here and count towards the live total.'
                  : 'A gift plays for everyone in the stream and adds to the host’s total.'}
              </Text>

              <Text style={styles.section}>Sent in this live</Text>
              {gifts.length === 0 ? (
                <Text style={styles.note}>No gifts yet.</Text>
              ) : (
                gifts
                  .slice()
                  .reverse()
                  .map((item) => (
                    <View key={item.id} style={styles.giftRow}>
                      <Image source={{ uri: item.avatar }} style={styles.avatar} />
                      <Text style={styles.giftText}>
                        <Text style={styles.user}>{item.username}</Text> sent {item.giftName}
                      </Text>
                      <Text style={styles.emoji}>{item.emoji}</Text>
                      <Text style={styles.price}>${item.price}</Text>
                    </View>
                  ))
              )}
            </>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="gift-outline" size={34} color={LIVE.muted} />
              <Text style={styles.note}>This live has ended, so gifts are closed.</Text>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>

      {burst ? (
        <View pointerEvents="none" style={styles.burst}>
          <Text style={styles.burstEmoji}>{burst.emoji}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: LIVE.background },
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LIVE.border,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, alignItems: 'center' },
  title: { color: LIVE.text, fontSize: 16, fontWeight: '700' },
  subtitle: { color: LIVE.muted, fontSize: 11, marginTop: 1 },
  content: { padding: 16, gap: 14 },
  note: { color: LIVE.muted, fontSize: 12, lineHeight: 18 },
  section: { color: LIVE.text, fontSize: 13, fontWeight: '700', marginTop: 6 },
  giftRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  avatar: { width: 30, height: 30, borderRadius: 15 },
  giftText: { color: LIVE.text, fontSize: 13, flex: 1 },
  user: { fontWeight: '700' },
  emoji: { fontSize: 20 },
  price: { color: LIVE.muted, fontSize: 12, minWidth: 34, textAlign: 'right' },
  emptyState: { alignItems: 'center', gap: 10, paddingTop: 40 },
  burst: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  burstEmoji: { fontSize: 120 },
});
