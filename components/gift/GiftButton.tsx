/**
 * The gift button, the same everywhere.
 *
 * One widget, three places:
 *   - the feed action row of a video post  (postId + postType 'video')
 *   - the feed action row of a photo post  (postId + postType 'photo')
 *   - the profile action row              (postId null, postType 'profile')
 *
 * It owns its own sheet, so a screen only places the button. On your own post
 * there is no button: the row shows "125 gifts received" instead, because you
 * cannot gift yourself. On your own profile the button is not drawn at all; the
 * profile shows Edit profile and Share profile there.
 *
 * The count is the post's own `gifts` plus every gift sent from this device, so
 * the number goes up as soon as a gift is sent.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { MediaSource } from '@/lib/feed';
import { useGiftStore } from '@/store/giftStore';
import { useProfileStore } from '@/store/profileStore';
import { GiftSheet, type GiftPostType } from './GiftSheet';

type Props = {
  /** The account that receives the gift. */
  receiverId: string;
  /** Null or absent means a gift to the person, from their profile. */
  postId?: string | null;
  postType: GiftPostType;
  /** Post thumbnail, or the profile photo for a profile gift. */
  thumbnail?: MediaSource | null;
  /** The post caption, shown in the sheet for a post gift. */
  caption?: string;
  /** Gifts already on the post, from the post record. */
  postGifts?: number;
  /** 'action' is the feed icon row; 'profile' is the button under the bio. */
  variant?: 'action' | 'profile';
};

export function GiftButton({
  receiverId,
  postId,
  postType,
  thumbnail,
  caption,
  postGifts = 0,
  variant = 'action',
}: Props) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const gifts = useGiftStore((state) => state.gifts);
  const [open, setOpen] = useState(false);

  const isOwn = Boolean(me) && receiverId === me;
  const sentHere = postId
    ? gifts.filter((gift) => gift.postId === postId).length
    : 0;
  const count = postGifts + sentHere;

  // Your own profile has no gift button: Edit profile and Share profile are there.
  if (isOwn && variant === 'profile') return null;

  const sheet = (
    <GiftSheet
      visible={open}
      onClose={() => setOpen(false)}
      receiver={receiverId}
      postId={postId ?? null}
      postType={postType}
      thumbnail={thumbnail}
      caption={caption}
    />
  );

  // Your own post: the number of gifts it received, and no way to send one.
  if (isOwn) {
    return (
      <View style={styles.ownSlot}>
        <Text style={[styles.ownText, { color: theme.textMuted }]}>
          {count} {count === 1 ? 'gift' : 'gifts'} received
        </Text>
      </View>
    );
  }

  if (variant === 'profile') {
    return (
      <>
        <Pressable
          onPress={() => setOpen(true)}
          style={[styles.profileButton, { borderColor: theme.ai, backgroundColor: theme.background }]}
          accessibilityRole="button"
          accessibilityLabel={`Send a gift to ${receiverId}`}>
          <Ionicons name="gift-outline" size={18} color={theme.ai} />
          <Text style={[styles.profileText, { color: theme.text }]}>Gift</Text>
        </Pressable>
        {sheet}
      </>
    );
  }

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={styles.action}
        accessibilityRole="button"
        accessibilityLabel={`Send a gift${count ? `, ${count} sent` : ''}`}>
        <Ionicons name="gift-outline" size={24} color={theme.text} />
        {count > 0 ? (
          <Text style={[styles.count, { color: theme.textMuted }]} numberOfLines={1}>
            {count} gifts
          </Text>
        ) : null}
      </Pressable>
      {sheet}
    </>
  );
}

const styles = StyleSheet.create({
  action: {
    minWidth: 56,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  count: { fontSize: 13 },
  ownSlot: { minWidth: 56, minHeight: 48, alignItems: 'center', justifyContent: 'center', flexShrink: 1, maxWidth: 130 },
  ownText: { fontSize: 13, textAlign: 'center' },
  profileButton: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    minWidth: 84,
  },
  profileText: { fontSize: 15, fontWeight: '500' },
});
