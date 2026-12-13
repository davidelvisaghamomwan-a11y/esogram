/**
 * Send Gift to one account — the sheet behind the feed gift icon and the Gift
 * button on a profile.
 *
 *   Send Gift to @urban.foodie
 *   [thumbnail]  Best ramen in town          (a post gift)
 *   - or -
 *   [avatar]  Support this creator           (a profile gift)
 *   [Rose 50] [Heart 100] [Cake 500] …
 *   [ Send Gift ]
 *
 * A post gift is linked to that post (`postId` + `postType`), so the count on
 * the post goes up and the creator's Earnings shows which post earned it. A
 * profile gift has `postId: null`: it is for the person, and Earnings shows it
 * as "Gift from profile".
 *
 * The coins leave the balance here; with too few coins the sheet opens Buy
 * Coins. The money itself settles on the device in this build (see
 * `store/giftStore.ts`).
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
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
import { useTheme } from '@/lib/theme';
import { toImageSource, type MediaSource } from '@/lib/feed';
import { GIFT_SHEET_ITEMS } from '@/data/mockGifts';
import { useGiftStore } from '@/store/giftStore';
import { useProfileStore } from '@/store/profileStore';
import { go } from '@/utils/navigation';
import { GiftTiles } from './GiftTiles';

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

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [sent, setSent] = useState<string | null>(null);

  const selected = GIFT_SHEET_ITEMS.find((item) => item.id === selectedId) ?? null;
  const sheetWidth = Math.min(width, 480);
  const tileWidth = Math.floor((sheetWidth - 40 - 20) / 3);
  const isProfileGift = !postId;

  useEffect(() => {
    if (!visible) {
      setNote('');
      setSent(null);
    }
  }, [visible]);

  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => setSent(null), 2200);
    return () => clearTimeout(timer);
  }, [sent]);

  const send = () => {
    if (!selected) return;
    if (receiver === me) {
      setNote('You cannot gift yourself');
      return;
    }
    // Too few coins: say so, and offer the free way to earn them.
    if (balance < selected.priceCoins) {
      setNote('Not enough coins');
      return;
    }
    const gift = sendGift({
      item: selected,
      senderId: me,
      receiverId: receiver,
      message: '',
      postId: postId ?? undefined,
      postType,
      postThumbnail: typeof thumbnail === 'string' ? thumbnail : undefined,
    });
    if (!gift) {
      setNote('Could not send this gift');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setNote('');
    setSent(`${selected.name} sent to @${receiver}`);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close gifts" />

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

          <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
            Send Gift to @{receiver}
          </Text>

          {isProfileGift ? (
            <View style={styles.profileBlock}>
              {thumbnail ? (
                <Image source={toImageSource(thumbnail)} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, { backgroundColor: theme.surface }]} />
              )}
              <Text style={[styles.support, { color: theme.textMuted }]}>Support this creator</Text>
            </View>
          ) : (
            <View style={styles.postBlock}>
              <View>
                {thumbnail ? (
                  <Image source={toImageSource(thumbnail)} style={styles.thumb} />
                ) : (
                  <View style={[styles.thumb, { backgroundColor: theme.surface }]} />
                )}
                {postType === 'video' ? (
                  <View style={styles.playBadge}>
                    <Ionicons name="play" size={11} color="#FFFFFF" />
                  </View>
                ) : null}
              </View>
              <Text style={[styles.caption, { color: theme.textMuted }]} numberOfLines={2}>
                {caption?.trim() || (postType === 'video' ? 'Your video' : 'Your photo')}
              </Text>
            </View>
          )}

          <GiftTiles
            items={GIFT_SHEET_ITEMS}
            selectedId={selectedId}
            onPick={(item) => setSelectedId(item.id)}
            tileWidth={tileWidth}
          />

          {note ? <Text style={[styles.note, { color: theme.danger }]}>{note}</Text> : null}
          {sent ? (
            <Text style={[styles.note, { color: theme.accent }]} accessibilityLiveRegion="polite">
              Gift sent · {sent}
            </Text>
          ) : null}

          <Pressable
            onPress={send}
            disabled={!selected}
            style={[styles.sendButton, { backgroundColor: selected ? theme.accent : theme.surface }]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !selected }}
            accessibilityLabel={
              selected ? `Send Gift, ${selected.name}, ${selected.priceCoins} coins` : 'Select a gift'
            }>
            <Text style={[styles.sendText, { color: selected ? theme.onAccent : theme.textMuted }]}>
              {selected ? 'Send Gift' : 'Select a gift'}
            </Text>
          </Pressable>

          {selected && balance < selected.priceCoins ? (
            <>
              <Pressable
                onPress={() => {
                  onClose();
                  go('/ads/watch');
                }}
                style={[styles.earnButton, { borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel="Watch Ad to Earn">
                <Ionicons name="play-circle-outline" size={18} color={theme.text} />
                <Text style={[styles.earnText, { color: theme.text }]}>Watch Ad to Earn</Text>
              </Pressable>
              {/* The paid way out stays here too, for anyone who would rather buy. */}
              <Pressable
                onPress={() => {
                  onClose();
                  go('/gift/shop');
                }}
                style={styles.buyLink}
                accessibilityRole="button"
                accessibilityLabel="Buy Coins">
                <Text style={[styles.buyLinkText, { color: theme.accent }]}>Buy Coins</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.35)' },
  sheet: {
    alignSelf: 'center',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 8,
  },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center' },
  title: { fontSize: 20, fontWeight: '800', textAlign: 'center', marginTop: 12, paddingHorizontal: 20 },
  postBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 4,
  },
  thumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: '#EFEFEF' },
  playBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: { flex: 1, fontSize: 13, lineHeight: 18 },
  profileBlock: { alignItems: 'center', gap: 6, paddingTop: 12, paddingBottom: 4 },
  avatar: { width: 76, height: 76, borderRadius: 38 },
  support: { fontSize: 14 },
  note: { fontSize: 13, textAlign: 'center', paddingHorizontal: 20, paddingTop: 8 },
  sendButton: {
    height: 50,
    borderRadius: 12,
    marginHorizontal: 20,
    marginTop: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: { fontSize: 16, fontWeight: '700' },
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
  buyLink: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  buyLinkText: { fontSize: 14, fontWeight: '700' },
});
