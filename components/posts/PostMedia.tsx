/**
 * The media area: one photo, one video, or a carousel.
 *
 * Photo rules (Instagram):
 *   - Full media width, own ratio (1:1 or 4:5), no card border.
 *   - One tap: show or hide the tag chips. A photo with no tags does nothing.
 *   - Two taps: like, with the big heart and a haptic.
 *   - Long press: the Alt Text sheet.
 *   - A carousel shows dots, a "1/4" counter and a smooth swipe.
 *
 * A video keeps the same width as a photo; the player owns its own controls.
 */
import { useEffect, useRef, useState } from 'react';
import { fetchPostTags } from '@/lib/tagApi';
import type { Tag } from '@/lib/mockTags';
import { Animated, Pressable as RNPressable, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import * as Haptics from 'expo-haptics';
import { toImageSource, type FeedPost } from '@/lib/feed';
import { openPostEditor } from '@/lib/postEdit';
import { feedMediaHeight, useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useFeedPhotoStore } from '@/store/feedPhotoStore';
import { useTagStore } from '@/store/tagStore';
import { LikeAnimation } from './LikeAnimation';
import { PostCarousel } from './PostCarousel';
import { PostVideoPlayer } from './PostVideoPlayer';
import { FeedPhoto } from './FeedPhoto';
import { PhotoTags } from './PhotoTags';
import { AltTextSheet } from './AltTextSheet';

type Labels = { play: string; pause: string; mute: string; unmute: string };

type Props = {
  post: FeedPost;
  active: boolean;
  mediaWidth?: number;
  prepare?: boolean;
  onPlaybackStarted?: (postId: string) => void;
  labels: Labels;
  burst: number;
  onDoubleTapLike: () => void;
};

export function PostMedia({ post, active, mediaWidth: widthOverride, prepare = false, onPlaybackStarted, labels, burst, onDoubleTapLike }: Props) {
  const { mediaWidth: defaultMediaWidth, height: windowHeight } = useLayout();
  const mediaWidth = widthOverride ?? defaultMediaWidth;
  const theme = useTheme();
  // The AI scan can mark a post sensitive. It stays in the feed, but a cover
  // hides the photo or video until this viewer taps it.
  const [revealed, setRevealed] = useState(false);
  const me = useProfileStore((state) => state.me);
  const isOwnPost = Boolean(me) && post.author.username === me;
  const showTags = useFeedPhotoStore((state) => state.showTags === post.id);
  const toggleTags = useFeedPhotoStore((state) => state.toggleTags);
  const [savedTags, setSavedTags] = useState<Tag[]>([]);
  useEffect(() => {
    let alive = true;
    setSavedTags([]);
    if (active) void fetchPostTags(post.id).then((result) => {
      if (!alive || !result.ok) return;
      const tags = Array.isArray(result.data) ? result.data : [];
      setSavedTags(tags);
      useTagStore.getState().setTags(post.id, tags);
    });
    return () => { alive = false; };
  }, [post.id, active, me]);
  const [page, setPage] = useState(0);
  const [altOpen, setAltOpen] = useState(false);
  const lastTap = useRef(0);

  const single = post.media[0];
  const isCarousel = post.media.length > 1;
  // Vertical videos are tall (capped at 76% of the screen); photos stay at 4:5
  // or less; landscape media stays at 16:9 or less; a carousel uses slide 1.
  const height = feedMediaHeight(single, mediaWidth, windowHeight);
  const hasTags = savedTags.length > 0;
  const altText = (isCarousel ? post.media[page] : single)?.altText;

  /** One tap shows tags; a second tap within 300ms likes the post. */
  const handleTap = () => {
    if (post.author.isAi) {
      onDoubleTapLike();
      return;
    }
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      onDoubleTapLike();
      return;
    }
    lastTap.current = now;
    if (hasTags) toggleTags(post.id);
  };

  const handleLongPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setAltOpen(true);
  };

  if (post.sensitive && !revealed && !isOwnPost) {
    return (
      <View style={{ width: mediaWidth, height, maxWidth: '100%' }}>
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setRevealed(true);
          }}
          style={[styles.cover, { height, backgroundColor: theme.background }]}
          accessibilityRole="button"
          accessibilityLabel="Sensitive content. Tap to view it.">
          <Text style={[styles.coverTitle, { color: theme.text }]}>Sensitive content</Text>
          <Text style={[styles.coverNote, { color: theme.textMuted }]}>
            The automatic check marked this {single.type === 'video' ? 'video' : 'photo'} as sensitive.
          </Text>
          <View style={[styles.coverButton, { borderColor: theme.border }]}>
            <Text style={[styles.coverButtonText, { color: theme.text }]}>Tap to view</Text>
          </View>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ width: mediaWidth, height, maxWidth: '100%' }}>
      {isCarousel ? (
        <PostCarousel
          post={post}
          width={mediaWidth}
          height={height}
          active={active}
          prepare={prepare}
          onPlaybackStarted={onPlaybackStarted}
          labels={labels}
          audio={post.audio}
          postId={post.id}
          onDoubleTapLike={onDoubleTapLike}
          onTapMedia={handleTap}
          onLongPressMedia={handleLongPress}
          onPageChange={setPage}
        />
      ) : single.type === 'video' ? (
        <PostVideoPlayer
          source={toImageSource(single.url) as never}
          poster={single.thumbnail}
          audio={post.audio}
          width={mediaWidth}
          height={height}
          active={active}
          prepare={prepare}
          onPlaybackStarted={onPlaybackStarted}
          labels={labels}
          onDoubleTapLike={onDoubleTapLike}
          postId={post.id}
          taggedUsers={post.taggedUsers}
          openReelOnTap={post.author.isAi}
        />
      ) : (
        <RNPressable
          onPress={handleTap}
          onLongPress={handleLongPress}
          delayLongPress={350}
          style={{ width: mediaWidth, height }}
          accessibilityRole="button"
          accessibilityLabel={
            post.author.isAi
              ? 'Photo. Tap to like, long press for alt text'
              : post.taggedUsers?.length
              ? 'Photo. Tap to show tagged people, double tap to like, long press for alt text'
              : 'Photo. Double tap to like, long press for alt text'
          }>
          {/* The thumbnail fills the box while the full picture downloads. */}
          <FeedPhoto source={single.url} fallback={single.preview} placeholder={single.thumbnail} altText={single.altText} />
        </RNPressable>
      )}

      <LikeAnimation trigger={burst} />

      {/* Tag chips sit on the photo, not in a list under it. */}
      {hasTags ? (
        <PhotoTags tags={savedTags} usernames={[]} visible={showTags} />
      ) : null}

      {isCarousel ? (
        <View style={styles.dots} pointerEvents="none">
          {post.media.map((item, index) => (
            <Animated.View
              key={`dot-${item.id}`}
              style={[
                styles.dot,
                index === page ? styles.dotActive : null,
                { transform: [{ scale: index === page ? 1 : 0.85 }] },
              ]}
            />
          ))}
        </View>
      ) : null}

      <AltTextSheet
        visible={altOpen}
        altText={altText}
        isOwn={post.author.username === me}
        onClose={() => setAltOpen(false)}
        onEdit={() => {
          setAltOpen(false);
          openPostEditor(post);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 24,
  },
  coverTitle: { fontSize: 16, fontWeight: '700' },
  coverNote: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  coverButton: {
    marginTop: 4,
    minHeight: 48,
    paddingHorizontal: 22,
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  coverButtonText: { fontSize: 15, fontWeight: '600' },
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
    backgroundColor: 'rgba(255,255,255,0.5)',
  },
  dotActive: {
    backgroundColor: '#0095F6',
  },
});
