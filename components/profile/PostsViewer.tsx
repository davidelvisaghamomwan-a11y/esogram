/**
 * Posts viewer — what a tap on a profile grid tile opens.
 *
 * Scroll vertically through the same cards the home feed draws. A post
 * with several photos or videos swipes sideways exactly as it does at home,
 * and the three-dot menu on the card carries Edit, Archive and Delete for your
 * own post.
 *
 * Header: back arrow and "Posts". The back arrow closes the viewer.
 */
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
  type ViewToken,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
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
  onEndReached?: () => void;
  onDelete?: (post: FeedPost) => void;
  loading?: boolean;
  title?: string;
  tagged?: boolean;
};

export function PostsViewer({ posts, startIndex, onClose, onEndReached, onDelete, loading = false, title = 'Posts', tagged = false }: Props) {
  const theme = useTheme();
  const { contentMax } = useLayout();
  const listRef = useRef<FlatList<FeedPost>>(null);
  const initialIndex = Math.max(0, Math.min(startIndex, posts.length - 1));
  const [visibleId, setVisibleId] = useState<string | null>(null);
  const [index, setIndex] = useState(initialIndex);
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50 }).current;
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken<FeedPost>[] }) => {
    const visible = viewableItems.find((item) => item.isViewable && typeof item.index === 'number');
    setVisibleId(visible?.item.id ?? null);
    if (typeof visible?.index === 'number') setIndex(visible.index);
  }).current;
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attempts = useRef(0);
  const didPosition = useRef(false);
  useEffect(() => () => clearTimeout(retry.current), []);
  useEffect(() => {
    setIndex((current) => Math.max(0, Math.min(current, posts.length - 1)));
  }, [posts.length]);

  const goTo = useCallback((next: number) => {
    const safe = Math.max(0, Math.min(posts.length - 1, next));
    clearTimeout(retry.current);
    attempts.current = 0;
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
        <Text style={[styles.headerTitle, { color: theme.text }]}>{title}</Text>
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
          nestedScrollEnabled
          style={styles.list}
          contentContainerStyle={{ width: '100%', maxWidth: contentMax, alignSelf: 'center', paddingBottom: 24 }}
          keyExtractor={(item) => item.id}
          onContentSizeChange={() => {
            if (didPosition.current) return;
            didPosition.current = true;
            if (initialIndex > 0) {
              listRef.current?.scrollToIndex({ index: initialIndex, animated: false });
            }
          }}
          onScrollToIndexFailed={({ index, averageItemLength }) => {
            // Cards have different heights. Let the list measure the rows
            // around the target, then align the tapped post using its real offset.
            if (attempts.current++ >= 4) return;
            if (averageItemLength > 0) {
              listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
            }
            clearTimeout(retry.current);
            retry.current = setTimeout(() => {
              listRef.current?.scrollToIndex({ index, animated: false });
            }, 100);
          }}
          onScrollBeginDrag={() => clearTimeout(retry.current)}
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.5}
          ListFooterComponent={loading ? <ActivityIndicator color={theme.textMuted} style={{ paddingVertical: 16 }} /> : null}
          renderItem={({ item }) => <PostCard post={item} isVisible={item.id === visibleId} isTaggedView={tagged} onDelete={onDelete} />}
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
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  emptyText: { fontSize: 14 },
  list: { flex: 1 },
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
