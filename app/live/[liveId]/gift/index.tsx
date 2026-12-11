/**
 * Gifts during a live stream.
 *
 * Route: /live/:liveId/gift
 * Deep links: esogram://live/123/gift, https://esogram.app/live/123/gift
 *
 * A tap sends at once: the gift floats up over the stream and a line joins the
 * live chat. The host keeps 80% of the coins (20% platform fee). The
 * leaderboard lists the top gifters of this stream.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useGiftStore } from '@/store/giftStore';
import { useProfileStore } from '@/store/profileStore';
import { HOST_SHARE, coinsLabel, type GiftItem } from '@/data/mockGifts';
import { GiftGrid } from '@/components/gift/GiftPicker';
import { GiftGradient } from '@/components/dm/GiftBubble';
import { Notice, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

const HOST = 'jordan_hikes';

export default function LiveGiftRoute() {
  const params = useLocalSearchParams<{ liveId: string }>();
  return <LiveGift liveId={String(params.liveId)} />;
}

function LiveGift({ liveId }: { liveId: string }) {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const balance = useGiftStore((state) => state.balance);
  const gifts = useGiftStore((state) => state.gifts);
  const sendGift = useGiftStore((state) => state.sendGift);
  const { notice, show } = useNotice();
  const [floating, setFloating] = useState<{ id: string; emoji: string }[]>([]);
  const rise = useRef(new Animated.Value(0)).current;

  const liveGifts = gifts.filter((gift) => gift.liveId === liveId);
  const leaderboard = Object.entries(
    liveGifts.reduce<Record<string, number>>((total, gift) => {
      total[gift.senderId] = (total[gift.senderId] ?? 0) + 1;
      return total;
    }, {})
  ).sort((a, b) => b[1] - a[1]);

  const send = (item: GiftItem) => {
    if (HOST === me) {
      show('You cannot gift yourself');
      return;
    }
    const gift = sendGift({ item, senderId: me, receiverId: HOST, message: '', liveId });
    if (!gift) {
      show('Not enough coins');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setFloating((current) => [...current, { id: gift.id, emoji: item.emoji }]);
    rise.setValue(0);
    Animated.timing(rise, { toValue: 1, duration: 1500, useNativeDriver: true }).start(() => {
      setFloating((current) => current.filter((entry) => entry.id !== gift.id));
    });
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack(`/live/${liveId}`)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Live gifts</Text>
        <Text style={styles.balance}>{coinsLabel(balance)}</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
        <View style={styles.stage}>
          <GiftGradient />
          <Text style={styles.stageTitle}>You are watching {HOST}</Text>
          <Text style={styles.stageText}>
            Gifts float up here. Host keeps {Math.round(HOST_SHARE * 100)}% of the coins.
          </Text>
          {floating.map((entry) => (
            <Animated.Text
              key={entry.id}
              style={[
                styles.float,
                {
                  opacity: rise,
                  transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [0, -70] }) }],
                },
              ]}>
              {entry.emoji}
            </Animated.Text>
          ))}
        </View>

        <Text style={[styles.section, { color: theme.textMuted }]}>Top gifters</Text>
        {leaderboard.length ? (
          leaderboard.map(([username, count], index) => (
            <View key={username} style={[styles.leaderRow, { borderBottomColor: theme.border }]}>
              <Text style={[styles.rank, { color: theme.textMuted }]}>{index + 1}</Text>
              <Text style={[styles.leaderName, { color: theme.text }]}>{username}</Text>
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>{count} gifts</Text>
            </View>
          ))
        ) : (
          <Text style={{ color: theme.textMuted, paddingHorizontal: 16, fontSize: 12 }}>
            No live gifts yet. Be the first.
          </Text>
        )}

        <Pressable
          onPress={() => router.push(`/live/${liveId}/gifts`)}
          style={styles.historyLink}
          accessibilityRole="button">
          <Text style={{ color: theme.text, fontSize: 13, fontWeight: '600' }}>All gifts in this live</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
        </Pressable>

        <Text style={[styles.section, { color: theme.textMuted }]}>Send a gift</Text>
        <GiftGrid onPick={send} />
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
  stage: { margin: 16, borderRadius: 16, padding: 18, overflow: 'hidden', alignItems: 'center', minHeight: 110, justifyContent: 'center' },
  stageTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  stageText: { color: 'rgba(255,255,255,0.9)', fontSize: 12, marginTop: 4, textAlign: 'center' },
  float: { position: 'absolute', bottom: 12, right: 30, fontSize: 30 },
  section: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  leaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth },
  rank: { width: 16, fontSize: 13, fontWeight: '700' },
  leaderName: { flex: 1, fontSize: 14, fontWeight: '600' },
  historyLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, marginTop: 12, height: 44, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#FFF0F5' },
});
