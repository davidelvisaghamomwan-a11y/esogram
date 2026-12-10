import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { sendLiveGift } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';
import { useLiveUpgradeStore } from '@/store/liveUpgradeStore';

const GIFTS = [
  { id: 'rose', name: 'Rose', emoji: '🌹', coins: 10 },
  { id: 'heart', name: 'Heart', emoji: '💖', coins: 20 },
  { id: 'star', name: 'Star', emoji: '⭐', coins: 50 },
  { id: 'crown', name: 'Crown', emoji: '👑', coins: 500 },
] as const;

export default function LiveGiftPicker() {
  const { liveId } = useLocalSearchParams<{ liveId: string }>();
  const theme = useTheme();
  const layout = useLayout();
  const [sending, setSending] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [giftBanner, setGiftBanner] = useState<{ emoji: string; name: string; combo: number } | null>(null);
  const bannerProgress = useRef(new Animated.Value(0)).current;
  const send = async (giftId: string, name: string) => {
    if (!liveId || sending) return;
    setSending(giftId);
    setNotice('');
    try {
      const result = await sendLiveGift(liveId, giftId);
      const storedGift = useLiveUpgradeStore.getState().addGift(result.gift);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setGiftBanner({ emoji: storedGift.giftEmoji, name: storedGift.giftName, combo: storedGift.comboCount });
      bannerProgress.setValue(0);
      Animated.sequence([
        Animated.spring(bannerProgress, { toValue: 1, useNativeDriver: true, speed: 18 }),
        Animated.delay(3000),
        Animated.timing(bannerProgress, { toValue: 0, duration: 350, useNativeDriver: true }),
      ]).start();
      setNotice(storedGift.isCombo ? `${name} x${storedGift.comboCount} COMBO!` : `Sent ${name}!`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not send this gift.';
      setNotice(message);
      if (message.toLowerCase().includes('coins')) Alert.alert('Not enough coins', 'Your coin balance is checked securely. Add coins through the official in-app purchase flow when it is available.');
    } finally {
      setSending(null);
    }
  };
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => router.back()} style={styles.iconButton}><Text style={{ color: theme.text, fontSize: 24 }}>×</Text></Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Send a gift</Text>
        <Pressable onPress={() => router.push(`/live/${liveId}/gift/leaderboard`)} style={styles.link}><Text style={{ color: theme.accent, fontWeight: '700' }}>Top gifters</Text></Pressable>
      </View>
      {giftBanner ? <Animated.View style={[styles.giftBanner, {
        backgroundColor: theme.giftSurface,
        opacity: bannerProgress,
        transform: [{ translateY: bannerProgress.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }, { scale: bannerProgress.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
      }]}><Text style={styles.bannerEmoji}>{giftBanner.emoji}</Text><View style={{ flex: 1 }}><Text style={[styles.bannerTitle, { color: theme.overlayText }]}>You sent {giftBanner.name}</Text><Text style={[styles.bannerMeta, { color: theme.giftText }]}>{giftBanner.combo > 1 ? `x${giftBanner.combo} COMBO!` : 'Gift sent to the host'}</Text></View><Text style={styles.bannerSparkle}>✨</Text></Animated.View> : null}
      <View style={[styles.wallet, { backgroundColor: theme.surface, marginHorizontal: layout.gutter }]}>
        <Text style={[styles.walletText, { color: theme.text }]}>🪙 Coins</Text>
        <Text style={[styles.walletHint, { color: theme.textMuted }]}>Your live wallet balance is verified by Esogram before each gift.</Text>
      </View>
      <ScrollView contentContainerStyle={[styles.grid, { paddingHorizontal: layout.gutter }]}>
        {GIFTS.map((gift) => (
          <Pressable key={gift.id} disabled={!!sending} onPress={() => send(gift.id, gift.name)} style={[styles.gift, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={styles.emoji}>{gift.emoji}</Text>
            <Text style={[styles.giftName, { color: theme.text }]}>{gift.name}</Text>
            <Text style={[styles.price, { color: theme.giftAccent }]}>{gift.coins} 🪙</Text>
            {sending === gift.id ? <ActivityIndicator /> : <Text style={[styles.send, { color: theme.accent }]}>Tap to send</Text>}
          </Pressable>
        ))}
      </ScrollView>
      {!!notice && <Text accessibilityLiveRegion="polite" style={[styles.notice, { color: theme.text }]}>{notice}</Text>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: TOUCH_TARGET, height: TOUCH_TARGET, justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800' },
  link: { minHeight: TOUCH_TARGET, justifyContent: 'center' },
  giftBanner: { minHeight: 54, marginHorizontal: 16, marginTop: 10, paddingHorizontal: 14, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  bannerEmoji: { fontSize: 28 },
  bannerTitle: { fontSize: 13, fontWeight: '900' },
  bannerMeta: { fontSize: 11, marginTop: 2 },
  bannerSparkle: { fontSize: 22 },
  wallet: { marginTop: 16, padding: 14, borderRadius: 14, gap: 5 },
  walletText: { fontSize: 15, fontWeight: '800' },
  walletHint: { fontSize: 12, lineHeight: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingTop: 18, paddingBottom: 30 },
  gift: { width: '48%', minHeight: 158, borderWidth: 1, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 7, padding: 12 },
  emoji: { fontSize: 42 },
  giftName: { fontSize: 14, fontWeight: '800' },
  price: { fontSize: 13, fontWeight: '800' },
  send: { fontSize: 12, fontWeight: '700' },
  notice: { textAlign: 'center', padding: 14, fontSize: 13 },
});
