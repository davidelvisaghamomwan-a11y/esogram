/**
 * Posts viewer — what a tap on a profile grid tile opens.
 *
 * One post per page. Each page is the same card the home feed draws, so a post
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
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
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
};

export function PostsViewer({ posts, startIndex, onClose }: Props) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { contentMax } = useLayout();
  const listRef = useRef<FlatList<FeedPost>>(null);
  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min(startIndex, Math.max(0, posts.length - 1)))
  );
  // A wide window keeps the card at phone width and centres it.
  const cardWidth = Math.min(width, contentMax);

  // A deleted post shortens the list; the page index must stay inside it.
  useEffect(() => {
    if (index > posts.length - 1) setIndex(Math.max(0, posts.length - 1));
  }, [index, posts.length]);

  const goTo = (next: number) => {
    const safe = Math.max(0, Math.min(posts.length - 1, next));
    setIndex(safe);
    listRef.current?.scrollToOffset({ offset: safe * width, animated: true });
  };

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
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item) => item.id}
          initialScrollIndex={Math.min(startIndex, posts.length - 1)}
          getItemLayout={(_, itemIndex) => ({
            length: width,
            offset: width * itemIndex,
            index: itemIndex,
          })}
          onMomentumScrollEnd={(event) => {
            const page = Math.round(event.nativeEvent.contentOffset.x / Math.max(1, width));
            setIndex(Math.max(0, Math.min(posts.length - 1, page)));
          }}
          renderItem={({ item, index: itemIndex }) => (
            <ScrollView
              style={{ width }}
              contentContainerStyle={{ alignItems: 'center', paddingBottom: 24 }}
              showsVerticalScrollIndicator={false}>
              <View style={{ width: cardWidth }}>
                <PostCard post={item} isVisible={itemIndex === index} />
              </View>
            </ScrollView>
          )}
        />
      )}

      {/* A small counter, so a long grid says where the swipe is. */}
      {posts.length > 1 ? (
        <View style={[styles.footer, { borderTopColor: theme.border }]} pointerEvents="box-none">
          <Pressable
            onPress={() => goTo(index - 1)}
            disabled={index === 0}
            style={styles.arrow}
            accessibilityRole="button"
            accessibilityLabel="Previous post">
            <Ionicons
              name="chevron-back"
              size={22}
              color={index === 0 ? theme.textMuted : theme.text}
            />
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
            <Ionicons
              name="chevron-forward"
              size={22}
              color={index === posts.length - 1 ? theme.textMuted : theme.text}
            />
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
