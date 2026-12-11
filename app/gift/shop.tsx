/**
 * The gift shop.
 *
 * Route: /gift/shop
 * Deep links: instaclone://gift/shop, https://instaclone.app/gift/shop
 *
 * Balance at the top, a 3-column grid of gifts (gold border on premium), a
 * preview sheet with Send Gift, and the coin packs.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { AdBanner } from '@/components/ads/AdBanner';
import { useLayout } from '@/lib/layout';
import { useGiftStore } from '@/store/giftStore';
import { useDmStore } from '@/store/dmStore';
import { coinsLabel, type GiftItem } from '@/data/mockGifts';
import { CoinPacks, GiftGrid } from '@/components/gift/GiftPicker';
import { GiftGradient } from '@/components/dm/GiftBubble';
import { Notice, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

export default function GiftShopRoute() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const balance = useGiftStore((state) => state.balance);
  const buyCoins = useGiftStore((state) => state.buyCoins);
  const threads = useDmStore((state) => state.threads);
  const { notice, show } = useNotice();
  const [preview, setPreview] = useState<GiftItem | null>(null);
  const [coinsOpen, setCoinsOpen] = useState(false);

  // GET /api/gifts/balance + /api/gifts/history fill the wallet on open.
  useEffect(() => {
    void useGiftStore.getState().syncFromServer();
  }, []);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/direct/inbox')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Gift Shop</Text>
        <Pressable
          onPress={() => setCoinsOpen(true)}
          style={[styles.balance, { backgroundColor: '#FFF0F5' }]}
          accessibilityRole="button"
          accessibilityLabel={`Balance ${balance} coins. Buy coins`}>
          <Text style={styles.balanceText}>{coinsLabel(balance)}</Text>
          <Ionicons name="add-circle" size={16} color="#FF5C8A" />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
        <View style={styles.hero}>
          <GiftGradient />
          <Text style={styles.heroTitle}>Send a little joy</Text>
          <Text style={styles.heroText}>Gifts are private in chats, public under posts and live on stream.</Text>
        </View>

        <GiftGrid onPick={setPreview} />

        <Pressable
          onPress={() => go('/gift/history')}
          style={[styles.linkRow, { borderColor: theme.border }]}
          accessibilityRole="button">
          <Ionicons name="gift-outline" size={18} color={theme.text} />
          <Text style={[styles.linkText, { color: theme.text }]}>Gift history</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
        </Pressable>
      </ScrollView>

      {/* Preview */}
      <Modal visible={Boolean(preview)} transparent animationType="slide" onRequestClose={() => setPreview(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPreview(null)} />
        <View style={[styles.sheet, { backgroundColor: theme.background, paddingBottom: safeBottom + 16 }]}>
          {preview ? (
            <>
              <View style={styles.previewGift}>
                <GiftGradient />
                <Text style={{ fontSize: 64 }}>{preview.emoji}</Text>
              </View>
              <Text style={[styles.previewName, { color: theme.text }]}>{preview.name}</Text>
              <Text style={styles.previewPrice}>{preview.priceCoins} 🪙 · ${preview.priceUSD.toFixed(2)}</Text>
              {preview.isPremium ? <Text style={styles.premiumLine}>Premium gift</Text> : null}
              <Pressable
                onPress={() => {
                  const thread = threads[0];
                  setPreview(null);
                  if (!thread) {
                    show('Open a chat first');
                    return;
                  }
                  go(`/direct/t/${thread.id}/gift/send?item=${preview.id}`);
                }}
                style={styles.sendButton}
                accessibilityRole="button"
                accessibilityLabel={`Send ${preview.name}`}>
                <Text style={styles.sendText}>Send gift</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </Modal>

      {/* Buy coins */}
      <Modal visible={coinsOpen} transparent animationType="slide" onRequestClose={() => setCoinsOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setCoinsOpen(false)} />
        <View style={[styles.sheet, { backgroundColor: theme.background, paddingBottom: safeBottom + 16 }]}>
          <Text style={[styles.sheetTitle, { color: theme.text }]}>Buy coins</Text>
          <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 12 }}>
            Balance: {coinsLabel(balance)} · mock payment, no money moves
          </Text>
          <CoinPacks
            onBuy={(coins) => {
              void buyCoins(coins).then((ok) => {
                if (!ok) {
                  show('Could not add coins. Try again.');
                  return;
                }
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                setCoinsOpen(false);
                show('Coins added');
              });
            }}
          />
        </View>
      </Modal>

      <Notice message={notice} />
      <AdBanner placement="shop" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  balance: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, marginRight: 10 },
  balanceText: { fontSize: 13, fontWeight: '700', color: '#FF5C8A' },
  hero: { margin: 16, borderRadius: 16, padding: 16, overflow: 'hidden' },
  heroTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  heroText: { color: 'rgba(255,255,255,0.9)', fontSize: 12, marginTop: 4, lineHeight: 17 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 16, borderWidth: 1, borderRadius: 12, minHeight: 48, paddingHorizontal: 12 },
  linkText: { flex: 1, fontSize: 14, fontWeight: '600' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16 },
  previewGift: { alignSelf: 'center', width: 120, height: 120, borderRadius: 60, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  previewName: { fontSize: 18, fontWeight: '700', textAlign: 'center', marginTop: 10 },
  previewPrice: { fontSize: 14, fontWeight: '700', color: '#FF5C8A', textAlign: 'center', marginTop: 2 },
  premiumLine: { fontSize: 11, fontWeight: '700', color: '#FFC107', textAlign: 'center', marginTop: 4 },
  sendButton: { height: 48, borderRadius: 10, backgroundColor: '#FF5C8A', alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  sendText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  sheetTitle: { fontSize: 17, fontWeight: '700' },
});
