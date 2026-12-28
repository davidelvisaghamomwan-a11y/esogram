/**
 * Gifts in a Live — the sheet the gold gift icon opens.
 *
 * Uses the shared 2026 TikTok-style Gift sheet layout (`TikTokGiftSheetBody`)
 * over the softly dimmed live stream. A send is instant in Live, with no
 * confirm popup, so many gifts can follow one another without closing the sheet.
 */
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  GIFT_SHEET_ITEMS,
  GIFT_SHEET_ITEMS_BY_TAB,
  type GiftItem,
  type GiftSheetTab,
} from '@/data/mockGifts';
import { TikTokGiftSheetBody } from '@/components/gift/TikTokGiftSheetBody';
import { type Gift } from '@/lib/mockLive';
import { useTheme } from '@/lib/theme';
import { useGiftStore } from '@/store/giftStore';
import { go } from '@/utils/navigation';

const LIVE_LEGACY_ID_MAP: Record<string, string> = {
  'gift-reel-rose': 'rose',
  'gift-reel-heart': 'heart',
  'gift-reel-star': 'star',
  'gift-int-fire': 'fire',
  'gift-int-coffee': 'coffee',
  'gift-int-panda': 'panda',
};

function toLiveGift(item: GiftItem): Gift {
  return {
    id: LIVE_LEGACY_ID_MAP[item.id] ?? item.id,
    name: item.name,
    emoji: item.emoji,
    price: item.priceCoins,
    big: item.priceCoins >= 50,
  };
}

export function LiveGiftSheet({
  visible,
  onClose,
  onSend,
  disabled = false,
}: {
  visible: boolean;
  onClose: () => void;
  /** Sends the gift at once; the screen checks the balance and animates it. */
  onSend: (gift: Gift) => void;
  /** The host cannot send a gift to their own stream. */
  disabled?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const balance = useGiftStore((state) => state.balance);
  const [activeTab, setActiveTab] = useState<GiftSheetTab>('gifts');
  const [selectedId, setSelectedId] = useState<string | null>(GIFT_SHEET_ITEMS[0].id);

  const sheetWidth = Math.min(width, 480);

  useEffect(() => {
    if (visible) {
      setActiveTab('gifts');
      setSelectedId(GIFT_SHEET_ITEMS[0].id);
    }
  }, [visible]);

  const handleTabChange = (tab: GiftSheetTab) => {
    setActiveTab(tab);
    setSelectedId(GIFT_SHEET_ITEMS_BY_TAB[tab][0]?.id ?? null);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        {/* The stream above stays live and softly dimmed; a tap closes the sheet. */}
        <Pressable
          style={[styles.above, { backgroundColor: theme.overlayScrim }]}
          onPress={onClose}
          accessibilityLabel="Close gifts"
        />

        <TikTokGiftSheetBody
          sheetWidth={sheetWidth}
          bottomPadding={Math.max(insets.bottom, 12) + 6}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          selectedId={selectedId}
          onPick={(item) => setSelectedId(item.id)}
          onSend={(item) => {
            if (!disabled) onSend(toLiveGift(item));
          }}
          onRecharge={() => {
            onClose();
            go('/gift/shop');
          }}
          balance={balance}
          disabled={disabled}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  above: { flex: 1 },
});
