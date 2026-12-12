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
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewToken,
} from 'react-native';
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
};

export function PostsViewer({ posts, startIndex, onClose, onEndReached }: Props) {
  const theme = useTheme();
  const { contentMax } = useLayout();
  const listRef = useRef<FlatList<FeedPost>>(null);
  const initialIndex = Math.max(0, Math.min(startIndex, posts.length - 1));
  const [visibleId, setVisibleId] = useState<string | null>(null);
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50 }).current;
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken<FeedPost>[] }) => {
    setVisibleId(viewableItems[0]?.item.id ?? null);
  }).current;
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attempts = useRef(0);
  const didPosition = useRef(false);
  useEffect(() => () => clearTimeout(retry.current), [posts.length]);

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
          renderItem={({ item }) => <PostCard post={item} isVisible={item.id === visibleId} />}
        />
      )}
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
});
