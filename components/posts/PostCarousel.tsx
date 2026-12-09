import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { toImageSource, type FeedPost } from '@/lib/feed';
import { PostVideoPlayer } from './PostVideoPlayer';
import { LINE, TEXT } from './theme';

type Labels = { play: string; pause: string; mute: string; unmute: string };

type Props = {
  post: FeedPost;
  width: number;
  /** The post is on screen; videos may play. */
  active: boolean;
  labels: Labels;
  onDoubleTapLike: () => void;
  onDoubleTapMedia: () => void;
  onPageChange: (page: number) => void;
};

/** A sideways pager of photos and videos with a "1/5" badge. */
export function PostCarousel({
  post,
  width,
  active,
  labels,
  onDoubleTapLike,
  onDoubleTapMedia,
  onPageChange,
}: Props) {
  const [page, setPage] = useState(0);
  const media = post.media;

  return (
    <View style={{ width, height: width }}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) => {
          const next = Math.round(event.nativeEvent.contentOffset.x / width);
          const safe = Math.max(0, Math.min(media.length - 1, next));
          setPage(safe);
          onPageChange(safe);
        }}>
        {media.map((item, index) => (
          <View key={item.id} style={{ width, height: width }}>
            {item.type === 'video' ? (
              <PostVideoPlayer
                source={typeof item.url === 'string' ? { uri: item.url } : item.url}
                poster={item.thumbnail}
                size={width}
                active={active && page === index}
                labels={labels}
                onDoubleTapLike={onDoubleTapLike}
              />
            ) : (
              <Pressable onPress={onDoubleTapMedia} style={{ width, height: width }}>
                <Image
                  source={toImageSource(item.url)}
                  style={{ width, height: width, backgroundColor: LINE }}
                  resizeMode="cover"
                  accessibilityLabel={item.altText}
                />
              </Pressable>
            )}
          </View>
        ))}
      </ScrollView>

      {media.length > 1 ? (
        <View style={styles.badge} pointerEvents="none">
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
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    color: TEXT,
    fontSize: 11,
    fontWeight: '700',
  },
});
