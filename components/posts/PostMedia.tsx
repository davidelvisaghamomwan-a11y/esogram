import { useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { toImageSource, type FeedPost } from '@/lib/feed';
import { mediaAspectRatio, useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { LikeAnimation } from './LikeAnimation';
import { PostVideoPlayer } from './PostVideoPlayer';

type Props = {
  post: FeedPost;
  active: boolean;
  burst: number;
  onDoubleTapLike: () => void;
};

/**
 * The media area: one photo, one video, or a carousel.
 *
 * - Double tap likes the post and plays the big heart.
 * - Single tap on a photo with tagged people shows their chips; a chip opens
 *   that profile. Tap again to hide.
 * - Long press opens the alt-text sheet, which screen readers and low-vision
 *   users need.
 * - A carousel pages sideways with dots and a "1/4" counter.
 */
export function PostMedia({ post, active, burst, onDoubleTapLike }: Props) {
  const theme = useTheme();
  const router = useRouter();
  const { mediaWidth } = useLayout();
  const users = useProfileStore((state) => state.users);
  const [page, setPage] = useState(0);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [altOpen, setAltOpen] = useState(false);
  const lastTap = useRef(0);

  const media = post.media.length
    ? post.media
    : [{ id: `${post.id}-fallback`, type: 'image' as const, url: post.image ?? '', width: 1080, height: 1080 }];
  const current = media[Math.min(page, media.length - 1)];
  const isCarousel = media.length > 1;
  const ratio = mediaAspectRatio(current.type, current.width, current.height);
  const height = Math.round(mediaWidth / ratio);
  const tagged = post.taggedUsers ?? [];

  const handleTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      onDoubleTapLike();
      return;
    }
    lastTap.current = now;
    if (tagged.length) setTagsOpen((value) => !value);
  };

  const handleLongPress = () => {
    if (current.altText) setAltOpen(true);
  };

  return (
    <View style={{ width: mediaWidth, aspectRatio: ratio, maxWidth: '100%' }}>
      {isCarousel ? (
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(event) => {
            const next = Math.round(event.nativeEvent.contentOffset.x / mediaWidth);
            setPage(Math.max(0, Math.min(media.length - 1, next)));
          }}>
          {media.map((item) => {
            const slideRatio = mediaAspectRatio(item.type, item.width, item.height);
            const slideHeight = Math.round(mediaWidth / slideRatio);
            return (
              <View key={item.id} style={{ width: mediaWidth, height }}>
                {item.type === 'video' ? (
                  <PostVideoPlayer
                    source={typeof item.url === 'string' ? { uri: item.url } : item.url}
                    poster={item.thumbnail}
                    width={mediaWidth}
                    height={slideHeight}
                    active={active && media.indexOf(item) === page}
                    labels={{ play: 'Play', pause: 'Pause', mute: 'Mute', unmute: 'Unmute' }}
                    onDoubleTapLike={onDoubleTapLike}
                  />
                ) : (
                  <Pressable
                    onPress={handleTap}
                    onLongPress={handleLongPress}
                    delayLongPress={450}
                    accessibilityRole="button"
                    accessibilityLabel={item.altText ?? 'Post photo'}>
                    <Image
                      source={toImageSource(item.url)}
                      style={{ width: '100%', height: '100%', backgroundColor: theme.skeleton }}
                      resizeMode="cover"
                    />
                  </Pressable>
                )}
              </View>
            );
          })}
        </ScrollView>
      ) : current.type === 'video' ? (
        <PostVideoPlayer
          source={typeof current.url === 'string' ? { uri: current.url } : current.url}
          poster={current.thumbnail}
          width={mediaWidth}
          height={height}
          active={active}
          labels={{ play: 'Play', pause: 'Pause', mute: 'Mute', unmute: 'Unmute' }}
          onDoubleTapLike={onDoubleTapLike}
        />
      ) : (
        <Pressable
          onPress={handleTap}
          onLongPress={handleLongPress}
          delayLongPress={450}
          style={{ width: mediaWidth, height }}>
          <Image
            source={toImageSource(current.url)}
            style={{ width: '100%', height: '100%', backgroundColor: theme.skeleton }}
            resizeMode="cover"
            accessibilityLabel={current.altText}
          />
        </Pressable>
      )}

      <LikeAnimation trigger={burst} />

      {/* Counter and dots both follow the swipe. */}
      {isCarousel ? (
        <>
          <View style={[styles.counter, { backgroundColor: theme.scrim }]} pointerEvents="none">
            <Text style={styles.counterText}>
              {page + 1}/{media.length}
            </Text>
          </View>
          <View style={styles.dots} pointerEvents="none">
            {media.map((item, index) => (
              <View
                key={`dot-${item.id}`}
                style={[styles.dot, index === page ? styles.dotActive : null]}
              />
            ))}
          </View>
        </>
      ) : null}

      {tagsOpen
        ? tagged.map((username, index) => (
            <Pressable
              key={username}
              onPress={() => router.push(`/profile/${username}` as never)}
              style={[
                styles.tagChip,
                {
                  left: 20 + (index % 2) * 116,
                  top: 40 + Math.floor(index / 2) * 52,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Open ${username}`}>
              <Image source={{ uri: users[username]?.avatar }} style={styles.tagAvatar} />
              <Text style={styles.tagText} numberOfLines={1}>
                {username}
              </Text>
            </Pressable>
          ))
        : null}

      {tagged.length > 0 ? (
        <Pressable
          onPress={() => setTagsOpen((value) => !value)}
          style={styles.tagHint}
          accessibilityRole="button"
          accessibilityLabel="Tagged people">
          <Text style={styles.tagHintText}>{tagged.length} tagged</Text>
        </Pressable>
      ) : null}

      <Modal visible={altOpen} transparent animationType="slide" onRequestClose={() => setAltOpen(false)}>
        <Pressable style={[styles.altBackdrop, { backgroundColor: theme.scrim }]} onPress={() => setAltOpen(false)}>
          <Pressable
            style={[styles.altSheet, { backgroundColor: theme.elevated, borderColor: theme.border }]}
            onPress={() => {}}>
            <View style={[styles.handle, { backgroundColor: theme.border }]} />
            <Text style={[styles.altTitle, { color: theme.text }]}>Alt text</Text>
            <Text style={[styles.altBody, { color: theme.textMuted }]}>
              {current.altText ?? 'This photo has no alt text.'}
            </Text>
            <Pressable
              onPress={() => setAltOpen(false)}
              style={styles.altClose}
              accessibilityRole="button">
              <Text style={[styles.altCloseText, { color: theme.text }]}>Close</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  counter: {
    position: 'absolute',
    top: 10,
    right: 10,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  counterText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  dots: {
    position: 'absolute',
    bottom: 8,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  dotActive: {
    backgroundColor: '#FFFFFF',
  },
  tagChip: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 8,
    paddingVertical: 5,
    maxWidth: 140,
  },
  tagAvatar: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#444' },
  tagText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', flexShrink: 1 },
  tagHint: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    minHeight: 26,
    justifyContent: 'center',
  },
  tagHintText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  altBackdrop: { flex: 1, justifyContent: 'flex-end' },
  altSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 14 },
  altTitle: { fontSize: 16, fontWeight: '700' },
  altBody: { fontSize: 14, lineHeight: 20, marginTop: 8 },
  altClose: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  altCloseText: { fontSize: 15, fontWeight: '600' },
});
