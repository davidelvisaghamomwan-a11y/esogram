/**
 * Posts viewer — what a tap on a profile grid tile opens.
 *
 * Scroll vertically through every post of that profile in grid order. A post
 * with several photos or videos swipes sideways exactly as it does at home,
 * and the three-dot menu on the card carries Edit, Archive and Delete for your
 * own post. Videos autoplay muted; a tap on a video toggles sound inside this
 * viewer instead of opening the global Reel page.
 *
 * Header: back arrow, username and Posts. The back arrow closes the viewer,
 * which is a modal over the profile, so the grid keeps its tab and scroll.
 */
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { PostCard } from '@/components/posts/PostCard';
import { FeedToast } from '@/components/feed/FeedToast';
import { ProfileViewerContext } from './ProfileViewerContext';

type Props = {
  /** Every post the grid shows, newest first. */
  posts: FeedPost[];
  /** The post the tap came from. */
  startIndex: number;
  onClose: () => void;
  onEndReached?: () => void;
  onDelete?: (post: FeedPost) => void;
  /** Own profile only: ids of pinned posts and the pin/unpin action. */
  pinnedIds?: string[];
  onTogglePin?: (postId: string, pinned: boolean) => Promise<{ ok: boolean; message?: string }> | void;
  loading?: boolean;
  title?: string;
  /** Profile owner shown in the header. */
  username?: string;
  /** Close the viewer before an external page opens; Profile reopens it on return. */
  onBeforeLeave?: () => void;
  tagged?: boolean;
};

export function PostsViewer({ posts, startIndex, onClose, onEndReached, onDelete, pinnedIds = [], onTogglePin, loading = false, title = 'Posts', username, onBeforeLeave, tagged = false }: Props) {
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
  const positionTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clearPositionTimers = useCallback(() => {
    for (const timer of positionTimers.current) clearTimeout(timer);
    positionTimers.current = [];
  }, []);
  useEffect(() => () => {
    clearTimeout(retry.current);
    clearPositionTimers();
  }, [clearPositionTimers]);

  // Open on the tapped post. The modal can be laid out before the rows are
  // measured, so retry briefly until the list has its real offsets. A drag or
  // the arrow buttons cancel these retries.
  const positionInitial = useCallback(() => {
    if (didPosition.current || initialIndex <= 0) return;
    didPosition.current = true;
    const run = () => listRef.current?.scrollToIndex({ index: initialIndex, animated: false, viewPosition: 0 });
    run();
    for (const delay of [80, 200, 400, 700]) {
      positionTimers.current.push(setTimeout(run, delay));
    }
  }, [initialIndex]);
  useEffect(() => {
    setIndex((current) => Math.max(0, Math.min(current, posts.length - 1)));
  }, [posts.length]);

  // Videos in the profile viewer always start muted; the prior choice returns
  // when the viewer closes.
  useEffect(() => {
    const store = useFeedVideoStore.getState();
    const previous = store.isMutedGlobal;
    store.setMuted(true);
    return () => {
      useFeedVideoStore.getState().setMuted(previous);
    };
  }, []);

  const viewerContext = useMemo(
    () => ({ active: true, ownerUsername: username, beforeLeave: onBeforeLeave }),
    [username, onBeforeLeave]
  );

  const goTo = useCallback((next: number) => {
    const safe = Math.max(0, Math.min(posts.length - 1, next));
    clearTimeout(retry.current);
    clearPositionTimers();
    attempts.current = 0;
    setIndex(safe);
    listRef.current?.scrollToIndex({ index: safe, animated: true, viewPosition: 0 });
  }, [posts.length, clearPositionTimers]);

  return (
    <ProfileViewerContext.Provider value={viewerContext}>
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Pressable
            onPress={onClose}
            style={styles.headerSide}
            accessibilityRole="button"
            accessibilityLabel="Close posts">
            <Ionicons name="arrow-back" size={24} color={theme.text} />
          </Pressable>
          <View style={styles.headerCenter}>
            {username ? (
              <Text style={[styles.headerUsername, { color: theme.text }]} numberOfLines={1}>
                {username}
              </Text>
            ) : null}
            <Text style={[styles.headerTitle, { color: username ? theme.textMuted : theme.text }]} numberOfLines={1}>
              {title}
            </Text>
          </View>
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
            onLayout={positionInitial}
            onContentSizeChange={positionInitial}
            onScrollToIndexFailed={({ index, averageItemLength }) => {
              // Cards have different heights. Let the list measure the rows
              // around the target, then align the tapped post using its real offset.
              if (attempts.current++ >= 6) return;
              if (averageItemLength > 0) {
                listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
              }
              clearTimeout(retry.current);
              retry.current = setTimeout(() => {
                listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0 });
              }, 120);
            }}
            onScrollBeginDrag={() => {
              clearTimeout(retry.current);
              clearPositionTimers();
            }}
            viewabilityConfig={viewabilityConfig}
            onViewableItemsChanged={onViewableItemsChanged}
            onEndReached={onEndReached}
            onEndReachedThreshold={0.5}
            ListFooterComponent={loading ? <ActivityIndicator color={theme.textMuted} style={{ paddingVertical: 16 }} /> : null}
            renderItem={({ item }) => (
              <PostCard
                post={item}
                isVisible={item.id === visibleId}
                isTaggedView={tagged}
                pinned={pinnedIds.includes(item.id)}
                onTogglePin={onTogglePin}
                onDelete={onDelete}
              />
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
        <FeedToast />
      </SafeAreaView>
    </ProfileViewerContext.Provider>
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
  headerCenter: { flex: 1, alignItems: 'center' },
  headerUsername: { fontSize: 15, fontWeight: '700' },
  headerTitle: { fontSize: 12, marginTop: 1 },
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
