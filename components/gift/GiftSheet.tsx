/**
 * Send Gift to one account — the sheet behind the feed gift icon and the Gift
 * button on a profile.
 *
 * Uses the shared 2026 TikTok-style Gift sheet layout (`TikTokGiftSheetBody`)
 * with a compact context strip above the tabs so the sender still sees which
 * post or profile is being gifted.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  GIFT_SHEET_ITEMS,
  GIFT_SHEET_ITEMS_BY_TAB,
  type GiftItem,
  type GiftSheetTab,
} from '@/data/mockGifts';
import { toImageSource, type MediaSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { useGiftStore } from '@/store/giftStore';
import { useProfileStore } from '@/store/profileStore';
import { go } from '@/utils/navigation';
import { TikTokGiftSheetBody } from './TikTokGiftSheetBody';

export type GiftPostType = 'video' | 'photo' | 'profile' | 'live';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** The account that receives the gift. */
  receiver: string;
  /** The post the gift is for. Null or absent means the person. */
  postId?: string | null;
  postType: GiftPostType;
  /** Post thumbnail, or the profile photo for a profile gift. */
  thumbnail?: MediaSource | null;
  /** The post caption, so the sender sees which post is being gifted. */
  caption?: string;
};

export function GiftSheet({ visible, onClose, receiver, postId, postType, thumbnail, caption }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const me = useProfileStore((state) => state.me);
  const balance = useGiftStore((state) => state.balance);
  const sendGift = useGiftStore((state) => state.sendGift);

  const [activeTab, setActiveTab] = useState<GiftSheetTab>('gifts');
  const [selectedId, setSelectedId] = useState<string | null>(GIFT_SHEET_ITEMS[0].id);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const sendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tabItems = GIFT_SHEET_ITEMS_BY_TAB[activeTab];
  const selected = tabItems.find((item) => item.id === selectedId) ?? null;
  const sheetWidth = Math.min(width, 480);
  const isProfileGift = !postId;

  const clearSendTimer = () => {
    if (sendTimer.current) {
      clearTimeout(sendTimer.current);
      sendTimer.current = null;
    }
  };

  useEffect(() => {
    if (visible) {
      setActiveTab('gifts');
      setSelectedId(GIFT_SHEET_ITEMS[0].id);
      setNote('');
      setSending(false);
    } else {
      clearSendTimer();
      setNote('');
      setSending(false);
    }
  }, [visible]);

  useEffect(() => clearSendTimer, []);

  const handleTabChange = (tab: GiftSheetTab) => {
    if (sending) return;
    setActiveTab(tab);
    setSelectedId(GIFT_SHEET_ITEMS_BY_TAB[tab][0]?.id ?? null);
    setNote('');
  };

  const send = (item: GiftItem) => {
    if (sending) return;
    if (receiver === me) {
      setNote('You cannot gift yourself');
      return;
    }
    if (balance < item.priceCoins) {
      setNote('Not enough coins');
      return;
    }
    setNote('');
    setSending(true);
    sendTimer.current = setTimeout(() => {
      sendTimer.current = null;
      const gift = sendGift({
        item,
        senderId: me,
        receiverId: receiver,
        message: '',
        postId: postId ?? undefined,
        postType,
        postThumbnail: typeof thumbnail === 'string' ? thumbnail : undefined,
      });
      if (!gift) {
        setSending(false);
        setNote(useGiftStore.getState().balance < item.priceCoins ? 'Not enough coins' : 'Could not send this gift');
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setSending(false);
      useGiftStore.getState().announceGiftSent(receiver);
      onClose();
    }, 1000);
  };

  const headerContent = (
    <View style={styles.contextRow}>
      <View>
        {thumbnail ? (
          <Image
            source={toImageSource(thumbnail)}
            style={isProfileGift ? styles.avatar : styles.thumb}
          />
        ) : (
          <View
            style={[
              isProfileGift ? styles.avatar : styles.thumb,
              { backgroundColor: theme.surfaceAlt },
            ]}
          />
        )}
        {!isProfileGift && postType === 'video' ? (
          <View style={[styles.playBadge, { backgroundColor: theme.overlaySurface }]}>
            <Ionicons name="play" size={10} color={theme.overlayText} />
          </View>
        ) : null}
      </View>

      <View style={styles.contextText}>
        <Text style={[styles.receiver, { color: theme.text }]} numberOfLines={1}>
          Send Gift to @{receiver}
        </Text>
        <Text style={[styles.caption, { color: theme.textMuted }]} numberOfLines={1}>
          {isProfileGift
            ? 'Support this creator'
            : caption?.trim() || (postType === 'video' ? 'Your video' : 'Your photo')}
        </Text>
      </View>
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => { if (!sending) onClose(); }}>
      <View style={styles.root}>
        <Pressable
          style={[styles.backdrop, { backgroundColor: theme.scrim }]}
          onPress={() => { if (!sending) onClose(); }}
          accessibilityLabel="Close gifts"
        />

        <TikTokGiftSheetBody
          sheetWidth={sheetWidth}
          bottomPadding={Math.max(insets.bottom, 12) + 6}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          selectedId={selectedId}
          onPick={(item) => {
            if (!sending) {
              setSelectedId(item.id);
              setNote('');
            }
          }}
          onSend={send}
          onRecharge={() => {
            if (sending) return;
            onClose();
            go('/gift/shop');
          }}
          balance={balance}
          sending={sending}
          note={note}
          showWatchAd={Boolean(selected && balance < selected.priceCoins)}
          onWatchAd={() => {
            if (sending) return;
            onClose();
            go('/ads/watch');
          }}
          headerContent={headerContent}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1 },
  contextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 2,
  },
  thumb: { width: 38, height: 38, borderRadius: 8 },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  playBadge: {
    position: 'absolute',
    left: 3,
    bottom: 3,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextText: { flex: 1, gap: 1 },
  receiver: { fontSize: 14, fontWeight: '700' },
  caption: { fontSize: 12 },
});
