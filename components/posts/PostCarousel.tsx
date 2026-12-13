/**
 * A sideways pager of photos and videos, with a "1/5" counter top-right.
 *
 * A swipe is the pager's job. A single tap shows the tag chips; a double tap
 * likes the post; a long press opens the Alt Text sheet. The parent owns the
 * tag state, so the chips stay above the pager (not inside a slide).
 */
import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { mediaAspectRatio } from '@/lib/layout';
import { toImageSource, type FeedPost } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { PostVideoPlayer } from './PostVideoPlayer';
import { FeedPhoto } from './FeedPhoto';

type Labels = { play: string; pause: string; mute: string; unmute: string };

type Props = {
  post: FeedPost;
  width: number;
  height: number;
  /** The post is on screen; videos may play. */
  active: boolean;
  labels: Labels;
  onDoubleTapLike: () => void;
  /** One tap on a photo: show or hide tags. */
  onTapMedia: () => void;
  /** Long press on a photo: Alt Text. */
  onLongPressMedia: () => void;
  onPageChange: (page: number) => void;
  postId?: string;
};

export function PostCarousel({
  post,
  width,
  height,
  active,
  labels,
  onDoubleTapLike,
  onTapMedia,
  onLongPressMedia,
  onPageChange,
  postId,
}: Props) {
  const theme = useTheme();
  const [page, setPage] = useState(0);
  const pageRef = useRef(0);
  const lastTap = useRef(0);
  const media = post.media;

  const updatePage = (offset: number) => {
    if (width <= 0) return;
    const next = Math.max(0, Math.min(media.length - 1, Math.round(offset / width)));
    if (next === pageRef.current) return;
    pageRef.current = next;
    setPage(next);
    onPageChange(next);
  };

  const tapPhoto = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      onDoubleTapLike();
      return;
    }
    lastTap.current = now;
    onTapMedia();
  };

  return (
    <View style={{ width, height }}>
      <FlatList
        data={media}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => {
          const ratio = mediaAspectRatio(item.width, item.height);
          const slideHeight = Math.round(width / ratio);
          return (
            <View style={{ width, height }}>
              {item.type === 'video' ? (
                <PostVideoPlayer
                  source={toImageSource(item.url) as never}
                  poster={item.thumbnail}
                  width={width}
                  height={slideHeight}
                  active={active && page === index}
                  labels={labels}
                  onDoubleTapLike={onDoubleTapLike}
                  postId={postId}
                  taggedUsers={post.taggedUsers}
                />
              ) : (
                <Pressable
                  onPress={tapPhoto}
                  onLongPress={onLongPressMedia}
                  delayLongPress={350}
                  style={{ width, height }}
                  accessibilityRole="button"
                  accessibilityLabel="Photo in a carousel. Tap for tags, double tap to like">
                  <FeedPhoto source={item.url} altText={item.altText} />
                </Pressable>
              )}
            </View>
          );
        }}
        horizontal
        pagingEnabled
        nestedScrollEnabled
        directionalLockEnabled
        snapToInterval={width}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        onMomentumScrollEnd={(event) => updatePage(event.nativeEvent.contentOffset.x)}
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        windowSize={3}
      />

      {media.length > 1 ? (
        <View style={[styles.badge, { backgroundColor: theme.scrim }]} pointerEvents="none">
          <Text style={styles.badgeText}>
            {page + 1}/{media.length}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: 10,
    right: 10,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
});
