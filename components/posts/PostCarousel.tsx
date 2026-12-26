/**
 * A sideways pager of photos and videos, with a "1/5" counter top-right.
 *
 * A swipe is the pager's job. A single tap shows the tag chips; a double tap
 * likes the post; a long press opens the Alt Text sheet. The parent owns the
 * tag state, so the chips stay above the pager (not inside a slide).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable as RNPressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { toImageSource, type FeedPost, type PostAudio } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { PostVideoPlayer } from './PostVideoPlayer';
import { FeedPhoto } from './FeedPhoto';
import { PostAudioRow } from './PostAudioRow';
import { sendRankingSignal } from '@/lib/rankingApi';
import { photoPageAtBeat, readPhotoBeatSchedule } from '@/lib/media/photoMusic';

type Labels = { play: string; pause: string; mute: string; unmute: string };

type Props = {
  post: FeedPost;
  width: number;
  height: number;
  /** The post is on screen; videos may play. */
  active: boolean;
  prepare?: boolean;
  onPlaybackStarted?: (postId: string) => void;
  labels: Labels;
  /** The post's chosen soundtrack, played by any video slide on screen. */
  audio?: PostAudio;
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
  prepare = false,
  onPlaybackStarted,
  labels,
  audio,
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
  const pager = useRef<ScrollView>(null);
  const manual = useRef(false);
  const beatSchedule = audio?.duration && !audio.loopToFit && media.every((item) => item.type === 'image')
    ? readPhotoBeatSchedule(audio.photoBeatMs, media.length, audio.duration) : undefined;
  useEffect(() => {
    if (!active) manual.current = false;
  }, [active, post.id]);
  const followBeat = useCallback((positionMs: number) => {
    if (!beatSchedule || manual.current || width <= 0 || !pager.current) return;
    const next = photoPageAtBeat(beatSchedule, positionMs);
    if (next === pageRef.current) return;
    pageRef.current = next;
    pager.current.scrollTo({ x: next * width, animated: false });
    setPage(next);
    onPageChange(next);
  }, [beatSchedule, onPageChange, width]);

  const updatePage = (offset: number) => {
    if (width <= 0) return;
    const next = Math.max(0, Math.min(media.length - 1, Math.round(offset / width)));
    if (next === pageRef.current) return;
    manual.current = true;
    pageRef.current = next;
    setPage(next);
    onPageChange(next);
    // A carousel swipe is a private interest signal for this post.
    sendRankingSignal({ postId: post.id, creatorId: post.author.id, signal: 'carousel_swipe', value: next + 1 });
  };

  const tapPhoto = () => {
    if (post.author.isAi) {
      onTapMedia();
      return;
    }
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
      <ScrollView
        ref={pager}
        onScrollBeginDrag={() => { manual.current = true; }}
        horizontal
        pagingEnabled
        nestedScrollEnabled
        directionalLockEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(event) => updatePage(event.nativeEvent.contentOffset.x)}
        onMomentumScrollEnd={(event) => {
          updatePage(event.nativeEvent.contentOffset.x);
        }}>
        {media.map((item, index) => {
          return (
            <View key={item.id} style={{ width, height }}>
              {item.type === 'video' ? (
                <PostVideoPlayer
                  source={toImageSource(item.url) as never}
                  poster={item.thumbnail}
                  width={width}
                  height={height}
                  active={active && page === index}
                  prepare={prepare && index === 0}
                  onPlaybackStarted={onPlaybackStarted}
                  labels={labels}
                  audio={audio}
                  onDoubleTapLike={onDoubleTapLike}
                  postId={postId}
                  taggedUsers={post.taggedUsers}
                  openReelOnTap={post.author.isAi}
                />
              ) : (
                <RNPressable
                  onPress={tapPhoto}
                  onLongPress={onLongPressMedia}
                  delayLongPress={350}
                  style={{ width, height }}
                  accessibilityRole="button"
                  accessibilityLabel={post.author.isAi ? "Photo in a carousel. Tap to like" : "Photo in a carousel. Tap for tags, double tap to like"}>
                  <FeedPhoto source={item.url} fallback={item.preview} placeholder={item.thumbnail} altText={item.altText} />
                </RNPressable>
              )}
            </View>
          );
        })}
      </ScrollView>

      {audio && media[page]?.type === 'image' ? (
        <PostAudioRow audio={audio} active={active} playable overlay onClipPosition={beatSchedule ? followBeat : undefined} sharedMute={media.some((item) => item.type === 'video')} />
      ) : null}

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
