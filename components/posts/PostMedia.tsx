import { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { toImageSource, type FeedPost } from '@/lib/feed';
import { mediaAspectRatio, useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { LikeAnimation } from './LikeAnimation';
import { PostCarousel } from './PostCarousel';
import { PostVideoPlayer } from './PostVideoPlayer';

type Labels = { play: string; pause: string; mute: string; unmute: string };

type Props = {
  post: FeedPost;
  active: boolean;
  labels: Labels;
  burst: number;
  onDoubleTapLike: () => void;
};

/**
 * The media area: one photo, one video, or a carousel. The width follows the
 * screen and the height follows the file's own ratio (1:1, 4:5 or 9:16), so
 * nothing stretches and nothing overflows. A double tap on a photo likes it.
 */
export function PostMedia({ post, active, labels, burst, onDoubleTapLike }: Props) {
  const theme = useTheme();
  const { mediaWidth } = useLayout();
  const [page, setPage] = useState(0);
  const lastTap = useRef(0);
  const single = post.media[0];
  const isCarousel = post.media.length > 1;
  const ratio = mediaAspectRatio(single.type, single.width, single.height);
  const height = Math.round(mediaWidth / ratio);

  const handlePhotoTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      onDoubleTapLike();
      return;
    }
    lastTap.current = now;
  };

  return (
    <View style={{ width: mediaWidth, aspectRatio: ratio, maxWidth: '100%' }}>
      {isCarousel ? (
        <PostCarousel
          post={post}
          width={mediaWidth}
          height={height}
          active={active}
          labels={labels}
          onDoubleTapLike={onDoubleTapLike}
          onDoubleTapMedia={handlePhotoTap}
          onPageChange={setPage}
        />
      ) : single.type === 'video' ? (
        <PostVideoPlayer
          source={typeof single.url === 'string' ? { uri: single.url } : single.url}
          poster={single.thumbnail}
          audio={post.audio}
          width={mediaWidth}
          height={height}
          active={active}
          labels={labels}
          onDoubleTapLike={onDoubleTapLike}
        />
      ) : (
        <Pressable onPress={handlePhotoTap} style={{ width: mediaWidth, height }}>
          <Image
            source={toImageSource(single.url)}
            style={{ width: '100%', height: '100%', backgroundColor: theme.skeleton }}
            resizeMode="cover"
            accessibilityLabel={single.altText}
          />
        </Pressable>
      )}

      <LikeAnimation trigger={burst} />

      {isCarousel ? (
        <View style={styles.dots} pointerEvents="none">
          {post.media.map((item, index) => (
            <View
              key={`dot-${item.id}`}
              style={[styles.dot, index === page ? styles.dotActive : null]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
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
});
