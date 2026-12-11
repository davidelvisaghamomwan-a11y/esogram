/**
 * Gift a post or a reel.
 *
 * Route: /post/:postId/gift
 * Deep links: esogram://post/123/gift, https://esogram.app/post/123/gift
 *
 * The gift is public: "Gifted by Alex 🌹" shows under the post. The creator is
 * paid the coins; there is no private accept step.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useGiftStore } from '@/store/giftStore';
import { useProfileStore } from '@/store/profileStore';
import { coinsLabel, type GiftItem } from '@/data/mockGifts';
import { GiftGrid } from '@/components/gift/GiftPicker';
import { GiftGradient } from '@/components/dm/GiftBubble';
import { Notice, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

export default function PostGiftRoute() {
  const params = useLocalSearchParams<{ postId: string }>();
  return <PostGift postId={String(params.postId)} />;
}

function PostGift({ postId }: { postId: string }) {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const post = useProfileStore((state) => state.posts.find((item) => item.id === postId));
  const balance = useGiftStore((state) => state.balance);
  const gifts = useGiftStore((state) => state.gifts);
  const sendGift = useGiftStore((state) => state.sendGift);
  const { notice, show } = useNotice();
  const [sentName, setSentName] = useState<string | null>(null);

  const author = post?.username ?? 'jordan_hikes';
  const postGifts = gifts.filter((gift) => gift.postId === postId);

  const send = (item: GiftItem) => {
    if (author === me) {
      show('You cannot gift yourself');
      return;
    }
    const gift = sendGift({ item, senderId: me, receiverId: author, message: '', postId });
    if (!gift) {
      show('Not enough coins');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setSentName(`${item.name} ${item.emoji}`);
    show('Gift sent');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack(`/post/${postId}`)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Gift this post</Text>
        <Text style={styles.balance}>{coinsLabel(balance)}</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
        <View style={styles.hero}>
          <GiftGradient />
          <Text style={styles.heroTitle}>Gift {author}</Text>
          <Text style={styles.heroText}>The gift shows under the post for everyone to see.</Text>
        </View>

        {postGifts.length ? (
          <View style={[styles.giftedBox, { backgroundColor: theme.surface }]}>
            {postGifts.map((gift) => (
              <Text key={gift.id} style={[styles.giftedLine, { color: theme.text }]}>
                Gifted by {gift.senderId} {gift.emoji}
              </Text>
            ))}
          </View>
        ) : null}
        {sentName ? (
          <Text style={[styles.giftedLine, { color: theme.text, paddingHorizontal: 16 }]}>
            Gifted by you {sentName}
          </Text>
        ) : null}

        <GiftGrid onPick={send} columns={3} />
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
  balance: { fontSize: 13, fontWeight: '700', color: '#FF5C8A', paddingRight: 14 },
  hero: { margin: 16, borderRadius: 16, padding: 18, overflow: 'hidden' },
  heroTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  heroText: { color: 'rgba(255,255,255,0.9)', fontSize: 12, marginTop: 4 },
  giftedBox: { marginHorizontal: 16, marginBottom: 8, borderRadius: 10, padding: 10, gap: 4 },
  giftedLine: { fontSize: 13, fontWeight: '600' },
});
