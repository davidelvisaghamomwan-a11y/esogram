/**
 * Gifts on a Reel — the sheet the gold gift icon opens.
 *
 * The sheet covers the bottom half of the player. The reel above it keeps
 * playing with the sound low, so the viewer never loses the video.
 *
 *   Gifts
 *   <balance> Coins · Buy Coins            -> /gift/shop, sheet stays open
 *   [grid of six gifts, 3 by 2]
 *   [ Send Gift ]  /  [ Select a gift ]
 *
 * A tap on a tile adds the blue border and the blue check. Send Gift asks
 * "Send Rose to @chef.marc for 50 coins" first. With too few coins the sheet
 * opens Buy Coins instead, and the same sheet is there on the way back.
 *
 * The gift record goes to `store/giftStore.ts` with `postId` = the reel, so the
 * count under the icon, the history and the detail page read one record. The
 * coins leave the balance here and the creator's share is settled on the gift
 * row, as the other gift screens do.
 */
import { Ionicons } from '@expo/vector-icons';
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
import { useTheme } from '@/lib/theme';
import { GIFT_SHEET_ITEMS, type GiftItem } from '@/data/mockGifts';
import { GiftTiles } from '@/components/gift/GiftTiles';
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

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<GiftItem | null>(null);
  const [note, setNote] = useState('');
  const [burst, setBurst] = useState<Burst | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const selected = GIFT_SHEET_ITEMS.find((item) => item.id === selectedId) ?? null;
  const sheetWidth = Math.min(width, 480);
  const tileWidth = Math.floor((sheetWidth - 40 - 20) / 3);

  // "Gift sent" sits at the top for a moment, then goes.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(timer);
  }, [toast]);

  // The animation runs for two seconds, then the sheet is clear again.
  useEffect(() => {
    if (!burst) return;
    const timer = setTimeout(() => setBurst(null), 2000);
    return () => clearTimeout(timer);
  }, [burst]);

  const pressSend = () => {
    if (!selected) return;
    if (creator === me) {
      setNote('You cannot gift your own reel');
      return;
    }
    // Too few coins: say so, and offer the free way to earn them.
    if (balance < selected.priceCoins) {
      setNote('Not enough coins');
      return;
    }
    setNote('');
    setConfirm(selected);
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
    // The tile stays chosen, so a second gift is two taps.
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        {/* The reel above stays live; a tap there closes the sheet. */}
        <Pressable
          style={styles.above}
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

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.background,
              paddingBottom: Math.max(insets.bottom, 12) + 8,
              width: sheetWidth,
            },
          ]}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />

          <Text style={[styles.title, { color: theme.text }]}>Gifts</Text>

          <Pressable
            onPress={() => go('/gift/shop')}
            style={styles.balanceRow}
            accessibilityRole="button"
            accessibilityLabel={`${balance.toLocaleString('en-US')} coins. Buy coins`}>
            <Text style={[styles.balance, { color: theme.accent }]}>
              {balance.toLocaleString('en-US')} Coins · Buy Coins
            </Text>
          </Pressable>

          <GiftTiles
            items={GIFT_SHEET_ITEMS}
            selectedId={selectedId}
            onPick={(item) => setSelectedId(item.id)}
            tileWidth={tileWidth}
          />

          {note ? <Text style={[styles.note, { color: theme.danger }]}>{note}</Text> : null}

          <Pressable
            onPress={pressSend}
            disabled={!selected}
            style={[
              styles.sendButton,
              { backgroundColor: selected ? theme.accent : theme.surface },
            ]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !selected }}
            accessibilityLabel={
              selected ? `Send Gift, ${selected.name}, ${selected.priceCoins} coins` : 'Select a gift'
            }>
            <Text
              style={[
                styles.sendText,
                { color: selected ? theme.onAccent : theme.textMuted },
              ]}>
              {selected ? 'Send Gift' : 'Select a gift'}
            </Text>
          </Pressable>

          {selected && balance < selected.priceCoins ? (
            <Pressable
              onPress={() => {
                onClose();
                go('/ads/watch');
              }}
              style={[styles.earnButton, { borderColor: theme.overlayBorder }]}
              accessibilityRole="button"
              accessibilityLabel="Watch Ad to Earn">
              <Ionicons name="play-circle-outline" size={18} color={theme.text} />
              <Text style={[styles.earnText, { color: theme.text }]}>Watch Ad to Earn</Text>
            </Pressable>
          ) : null}
        </View>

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
                  style={[styles.dialogButton, { backgroundColor: theme.accent }]}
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
      <Text style={styles.burstName}>{item.name}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  above: { flex: 1 },
  sheet: {
    alignSelf: 'center',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 8,
  },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center' },
  title: { fontSize: 20, fontWeight: '800', textAlign: 'center', marginTop: 12 },
  balanceRow: { alignSelf: 'flex-end', paddingHorizontal: 20, paddingVertical: 10 },
  balance: { fontSize: 15, fontWeight: '500' },
  note: { fontSize: 13, textAlign: 'center', paddingHorizontal: 20, paddingTop: 10 },
  sendButton: {
    height: 50,
    borderRadius: 12,
    marginHorizontal: 20,
    marginTop: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: { fontSize: 18, fontWeight: '700' },
  earnButton: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    marginHorizontal: 20,
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  earnText: { fontSize: 14, fontWeight: '700' },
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
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    textShadowColor: 'rgba(0, 0, 0, 0.45)',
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
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  dialogCancel: { fontSize: 15, fontWeight: '600' },
  dialogSend: { fontSize: 15, fontWeight: '700' },
});
