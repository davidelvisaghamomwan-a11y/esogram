/**
 * Gifts on a Reel — the sheet the gold gift icon opens.
 *
 * Uses the shared 2026 TikTok-style Gift sheet layout (`TikTokGiftSheetBody`)
 * over the softly dimmed vertical reel, while keeping the Reel confirmation
 * dialog, toast, and floating gift burst animation intact.
 */
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  GIFT_SHEET_ITEMS,
  GIFT_SHEET_ITEMS_BY_TAB,
  type GiftItem,
  type GiftSheetTab,
} from '@/data/mockGifts';
import { TikTokGiftSheetBody } from '@/components/gift/TikTokGiftSheetBody';
import { useTheme } from '@/lib/theme';
import { useGiftStore } from '@/store/giftStore';
import { useProfileStore } from '@/store/profileStore';
import { go } from '@/utils/navigation';

type Props = {
  /** The reel the gifts go to. */
  reelId: string;
  /** The reel's account. */
  creator: string;
  onClose: () => void;
};

type Burst = { id: number; item: GiftItem };

export function ReelGiftSheet({ reelId, creator, onClose }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const me = useProfileStore((state) => state.me);
  const balance = useGiftStore((state) => state.balance);
  const sendGift = useGiftStore((state) => state.sendGift);

  const [activeTab, setActiveTab] = useState<GiftSheetTab>('gifts');
  const [selectedId, setSelectedId] = useState<string | null>(GIFT_SHEET_ITEMS[0].id);
  const [confirm, setConfirm] = useState<GiftItem | null>(null);
  const [note, setNote] = useState('');
  const [burst, setBurst] = useState<Burst | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const tabItems = GIFT_SHEET_ITEMS_BY_TAB[activeTab];
  const selected = tabItems.find((item) => item.id === selectedId) ?? null;
  const sheetWidth = Math.min(width, 480);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!burst) return;
    const timer = setTimeout(() => setBurst(null), 2000);
    return () => clearTimeout(timer);
  }, [burst]);

  const handleTabChange = (tab: GiftSheetTab) => {
    setActiveTab(tab);
    setSelectedId(GIFT_SHEET_ITEMS_BY_TAB[tab][0]?.id ?? null);
    setNote('');
  };

  const pressSend = (item: GiftItem) => {
    if (creator === me) {
      setNote('You cannot gift your own reel');
      return;
    }
    if (balance < item.priceCoins) {
      setNote('Not enough coins');
      return;
    }
    setNote('');
    setConfirm(item);
  };

  const send = (item: GiftItem) => {
    setConfirm(null);
    const gift = sendGift({
      item,
      senderId: me,
      receiverId: creator,
      message: '',
      postId: reelId,
    });
    if (!gift) {
      setNote(balance < item.priceCoins ? 'Not enough coins' : 'Could not send this gift');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setNote('');
    setBurst({ id: Date.now(), item });
    setToast('Gift sent');
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        {/* The reel above stays softly dimmed; a tap there closes the sheet. */}
        <Pressable
          style={[styles.above, { backgroundColor: theme.overlayScrim }]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close gifts"
        />

        {toast ? (
          <View style={[styles.toast, { top: insets.top + 60, backgroundColor: theme.elevated }]}>
            <Text style={[styles.toastText, { color: theme.text }]}>{toast}</Text>
          </View>
        ) : null}

        <ReelGiftBurst burst={burst} top={Math.max(insets.top + 96, Math.round(height * 0.2))} />

        <TikTokGiftSheetBody
          sheetWidth={sheetWidth}
          bottomPadding={Math.max(insets.bottom, 12) + 6}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          selectedId={selectedId}
          onPick={(item) => {
            setSelectedId(item.id);
            setNote('');
          }}
          onSend={pressSend}
          onRecharge={() => go('/gift/shop')}
          balance={balance}
          note={note}
          showWatchAd={Boolean(selected && balance < selected.priceCoins)}
          onWatchAd={() => {
            onClose();
            go('/ads/watch');
          }}
        />

        {/* One tap to be sure: Cancel or Send. */}
        {confirm ? (
          <View style={[styles.dialogRoot, { backgroundColor: theme.scrim }]}>
            <View style={[styles.dialog, { backgroundColor: theme.elevated }]}>
              <Text style={[styles.dialogText, { color: theme.text }]}>
                Send {confirm.name} to @{creator} for {confirm.priceCoins} coins
              </Text>
              <View style={styles.dialogActions}>
                <Pressable
                  onPress={() => setConfirm(null)}
                  style={styles.dialogButton}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel">
                  <Text style={[styles.dialogCancel, { color: theme.textMuted }]}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={() => send(confirm)}
                  style={[styles.dialogButton, { backgroundColor: theme.giftSend }]}
                  accessibilityRole="button"
                  accessibilityLabel="Send">
                  <Text style={[styles.dialogSend, { color: theme.onAccent }]}>Send</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

/**
 * The gift flies up from the sheet to the middle of the reel: it grows from
 * half size to one and a half, holds, then fades out over two seconds.
 */
export function ReelGiftBurst({ burst, top }: { burst: Burst | null; top: number }) {
  if (!burst) return null;
  return <GiftFly key={burst.id} item={burst.item} top={top} />;
}

function GiftFly({ item, top }: { item: GiftItem; top: number }) {
  const theme = useTheme();
  const rise = useRef(new Animated.Value(0)).current;
  const grow = useRef(new Animated.Value(0.5)).current;
  const fade = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(rise, { toValue: 1, duration: 1000, useNativeDriver: true }),
      Animated.timing(grow, { toValue: 1.5, duration: 1200, useNativeDriver: true }),
      Animated.sequence([
        Animated.delay(1400),
        Animated.timing(fade, { toValue: 0, duration: 600, useNativeDriver: true }),
      ]),
    ]).start();
  }, [rise, grow, fade]);

  const translateY = rise.interpolate({ inputRange: [0, 1], outputRange: [180, 0] });

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.burst, { top, transform: [{ translateY }, { scale: grow }], opacity: fade }]}>
      <Text style={styles.burstEmoji}>{item.emoji}</Text>
      <Text style={[styles.burstName, { color: theme.overlayText, textShadowColor: theme.scrim }]}>
        {item.name}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  above: { flex: 1 },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: 260,
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  toastText: { fontSize: 13, fontWeight: '600' },
  burst: {
    position: 'absolute',
    alignSelf: 'center',
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: 4,
  },
  burstEmoji: { fontSize: 88 },
  burstName: {
    fontSize: 20,
    fontWeight: '800',
    textShadowRadius: 6,
  },
  dialogRoot: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  dialog: { width: '100%', maxWidth: 320, borderRadius: 16, padding: 20, gap: 18 },
  dialogText: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  dialogButton: {
    minWidth: 96,
    minHeight: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  dialogCancel: { fontSize: 15, fontWeight: '600' },
  dialogSend: { fontSize: 15, fontWeight: '700' },
});
