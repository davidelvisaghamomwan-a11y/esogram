/**
 * Full-screen photo viewer for the Search/Explore grid.
 *
 * One vertical paging FlatList holds the grid's photos in grid order. Swipe up
 * moves to the next photo, swipe down moves to the previous one, across
 * profiles. Every page is the same PostCard the feed uses, so like, comment,
 * share, save and the profile tap work on each post.
 *
 * The next and previous images are prefetched and the next page is mounted
 * ahead of time, so a swipe shows the photo at once.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PostCard } from '@/components/posts/PostCard';
import type { FeedPost, MediaSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';

type Props = {
  /** Photo posts in grid order. */
  posts: FeedPost[];
  /** Page of the tapped post. */
  initialIndex: number;
  onBack: () => void;
};

function sourceUri(source: MediaSource | undefined): string | undefined {
  if (typeof source === 'string') return source && /^[a-z][a-z0-9+.-]*:/i.test(source) ? source : undefined;
  if (source && typeof source === 'object' && 'uri' in source) return source.uri;
  return undefined;
}

/** Image URIs to warm for a post: the full photo and its thumbnail. */
function prefetchUris(post: FeedPost | undefined): string[] {
  if (!post) return [];
  const uris: string[] = [];
  for (const item of post.media) {
    const full = sourceUri(item.type === 'video' ? item.thumbnail ?? item.url : item.url);
    const thumb = sourceUri(item.thumbnail);
    if (full) uris.push(full);
    if (thumb && thumb !== full) uris.push(thumb);
  }
  return uris;
}

/** One post page. It scrolls inside its page only when the card is clearly taller. */
function PhotoPage({ post, height, active }: { post: FeedPost; height: number; active: boolean }) {
  const theme = useTheme();
  const [overflow, setOverflow] = useState(false);

  return (
    <View style={{ height, width: '100%', backgroundColor: theme.background }}>
      <ScrollView
        scrollEnabled={overflow}
        nestedScrollEnabled={overflow}
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={overflow}
        onContentSizeChange={(_, contentHeight) => {
          // Ignore rounding and a few pixels of layout noise; otherwise the
          // inner scroll captures small swipes and the vertical pager feels sticky.
          const next = contentHeight > height + 8;
          setOverflow((current) => (current === next ? current : next));
        }}>
        <PostCard post={post} isVisible={active} />
      </ScrollView>
    </View>
  );
}

export function ExplorePhotoViewer({ posts, initialIndex, onBack }: Props) {
  const theme = useTheme();
  const startIndex = Math.max(0, Math.min(initialIndex, Math.max(0, posts.length - 1)));
  const [activeIndex, setActiveIndex] = useState(startIndex);
  // Measured height of the pager. The list waits one layout frame so every
  // page, the snap interval and the start offset use the same exact height.
  const [pageHeight, setPageHeight] = useState(0);
  const pageHeightRef = useRef(0);

  // Preload the visible photo, the next two and the previous one.
  useEffect(() => {
    const uris = Array.from(
      new Set(
        [
          ...prefetchUris(posts[activeIndex]),
          ...prefetchUris(posts[activeIndex + 1]),
          ...prefetchUris(posts[activeIndex + 2]),
          ...prefetchUris(posts[activeIndex - 1]),
        ].filter(Boolean)
      )
    ) as string[];
    if (uris.length) void ExpoImage.prefetch(uris).catch(() => {});
  }, [activeIndex, posts]);

  // The settled page is the active one. Like the Reels pager, this cannot
  // report page 0 before `initialScrollIndex` has moved the list.
  const offsetRef = useRef(0);
  const draggingRef = useRef(false);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleToOffset = (offset: number) => {
    const height = pageHeightRef.current;
    if (height <= 0) return;
    const next = Math.max(0, Math.min(posts.length - 1, Math.round(offset / height)));
    setActiveIndex((current) => (current === next ? current : next));
  };
  const clearSettleTimer = () => {
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  };
  useEffect(() => () => clearSettleTimer(), []);
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offsetRef.current = event.nativeEvent.contentOffset.y;
    // Do not settle in the middle of a finger drag.
    if (draggingRef.current) return;
    // A mouse wheel, trackpad or keyboard scroll on web sends no momentum end.
    clearSettleTimer();
    settleTimerRef.current = setTimeout(() => settleToOffset(offsetRef.current), 120);
  };
  const onScrollBeginDrag = () => {
    draggingRef.current = true;
    clearSettleTimer();
  };
  const onScrollEndDrag = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    draggingRef.current = false;
    offsetRef.current = event.nativeEvent.contentOffset.y;
    clearSettleTimer();
    // Fallback for a short drag that does not start momentum on some devices.
    settleTimerRef.current = setTimeout(() => settleToOffset(offsetRef.current), 120);
  };
  const onMomentumScrollBegin = () => clearSettleTimer();
  const onMomentumScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    draggingRef.current = false;
    clearSettleTimer();
    offsetRef.current = event.nativeEvent.contentOffset.y;
    settleToOffset(offsetRef.current);
  };

  const data = useMemo(() => posts, [posts]);
  const start = Math.min(activeIndex, Math.max(0, data.length - 1));

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={onBack}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Post</Text>
        <View style={styles.headerButton} />
      </View>

      <View
        style={styles.pager}
        onLayout={(event) => {
          const next = Math.round(event.nativeEvent.layout.height);
          if (next <= 0) return;
          pageHeightRef.current = next;
          if (next !== pageHeight) setPageHeight(next);
        }}>
        {pageHeight > 0 && data.length > 0 ? (
          <FlatList
            key={`photo-pager-${pageHeight}`}
            data={data}
            keyExtractor={(post) => post.id}
            initialScrollIndex={start}
            getItemLayout={(_, index) => ({ length: pageHeight, offset: pageHeight * index, index })}
            extraData={activeIndex}
            pagingEnabled
            // Same one-page snap on Android as the Reels pager: native paging
            // stops at one page and a small drag snaps back.
            snapToInterval={Platform.OS === 'android' ? pageHeight : undefined}
            disableIntervalMomentum={Platform.OS === 'android'}
            showsVerticalScrollIndicator={false}
            decelerationRate="fast"
            windowSize={3}
            maxToRenderPerBatch={2}
            initialNumToRender={2}
            updateCellsBatchingPeriod={50}
            removeClippedSubviews
            scrollEventThrottle={16}
            onScroll={onScroll}
            onScrollBeginDrag={onScrollBeginDrag}
            onScrollEndDrag={onScrollEndDrag}
            onMomentumScrollBegin={onMomentumScrollBegin}
            onMomentumScrollEnd={onMomentumScrollEnd}
            renderItem={({ item, index }) => (
              <PhotoPage post={item} height={pageHeight} active={index === activeIndex} />
            )}
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  pager: { flex: 1 },
});
