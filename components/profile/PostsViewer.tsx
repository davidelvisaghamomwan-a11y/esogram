/**
 * Profile posts viewer.
 *
 * The outer list scrolls vertically between posts. PostCard's PostMedia owns
 * the horizontal carousel gesture, so swiping left/right changes photos only
 * within the current post while scrolling up/down changes posts.
 */
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import type { ViewToken } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import type { FeedPost } from '@/lib/feed';
import { PostCard } from '@/components/posts/PostCard';

type Props = {
  /** Every post the grid shows, newest first. */
  posts: FeedPost[];
  /** The post the tap came from. */
  startIndex: number;
  onClose: () => void;
};

export function PostsViewer({ posts, startIndex, onClose }: Props) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { contentMax } = useLayout();
  const listRef = useRef<FlatList<FeedPost>>(null);
  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min(startIndex, Math.max(0, posts.length - 1)))
  );
  const cardWidth = Math.min(width, contentMax);

  useEffect(() => {
    if (index > posts.length - 1) setIndex(Math.max(0, posts.length - 1));
  }, [index, posts.length]);

  // Scroll to the tapped grid item after the list has mounted. Post cards have
  // variable heights, so scrollToIndex's failure callback handles unmeasured
  // rows without imposing an incorrect fixed-height layout.
  useEffect(() => {
    if (!posts.length || startIndex <= 0) return;
    const frame = requestAnimationFrame(() => {
      listRef.current?.scrollToIndex({ index: Math.min(startIndex, posts.length - 1), animated: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [startIndex, posts.length]);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const visible = viewableItems.find((item) => item.isViewable && typeof item.index === 'number');
      if (typeof visible?.index === 'number') setIndex(visible.index);
    }
  ).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 35 }).current;

  const goTo = useCallback((next: number) => {
    const safe = Math.max(0, Math.min(posts.length - 1, next));
    setIndex(safe);
    listRef.current?.scrollToIndex({ index: safe, animated: true, viewPosition: 0 });
  }, [posts.length]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={onClose}
          style={styles.headerSide}
          accessibilityRole="button"
          accessibilityLabel="Close posts">
          <Ionicons name="arrow-back" size={24} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Posts</Text>
        <View style={styles.headerSide} />
      </View>

      {posts.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="images-outline" size={38} color={theme.textMuted} />
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>No posts here.</Text>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={posts}
          keyExtractor={(item) => item.id}
          horizontal={false}
          pagingEnabled={false}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          onScrollToIndexFailed={({ index: failedIndex, averageItemLength }) => {
            listRef.current?.scrollToOffset({
              offset: Math.max(0, averageItemLength * failedIndex),
              animated: false,
            });
            requestAnimationFrame(() => {
              listRef.current?.scrollToIndex({ index: failedIndex, animated: false });
            });
          }}
          contentContainerStyle={styles.posts}
          renderItem={({ item, index: itemIndex }) => (
            <View style={{ width: cardWidth, alignSelf: 'center' }}>
              <PostCard post={item} isVisible={itemIndex === index} />
            </View>
          )}
        />
      )}

      {posts.length > 1 ? (
        <View style={[styles.footer, { borderTopColor: theme.border }]}>
          <Pressable
            onPress={() => goTo(index - 1)}
            disabled={index === 0}
            style={styles.arrow}
            accessibilityRole="button"
            accessibilityLabel="Previous post">
            <Ionicons name="chevron-up" size={22} color={index === 0 ? theme.textMuted : theme.text} />
          </Pressable>
          <Text style={[styles.counter, { color: theme.textMuted }]}>
            {index + 1} / {posts.length}
          </Text>
          <Pressable
            onPress={() => goTo(index + 1)}
            disabled={index === posts.length - 1}
            style={styles.arrow}
            accessibilityRole="button"
            accessibilityLabel="Next post">
            <Ionicons name="chevron-down" size={22} color={index === posts.length - 1 ? theme.textMuted : theme.text} />
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
  },
  headerSide: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700' },
  posts: { paddingBottom: 24 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  emptyText: { fontSize: 14 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
  },
  arrow: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  counter: { fontSize: 13, fontWeight: '600' },
});
