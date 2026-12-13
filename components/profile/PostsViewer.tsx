/** A vertical feed opened at the post selected in a profile grid. */
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PostCard } from '@/components/posts/PostCard';
import type { FeedPost } from '@/lib/feed';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';

type Props = {
  posts: FeedPost[];
  startIndex: number;
  onClose: () => void;
  onDelete?: (post: FeedPost) => void;
  onEndReached?: () => void;
  loading?: boolean;
};

export function PostsViewer({ posts, startIndex, onClose, onDelete, onEndReached, loading = false }: Props) {
  const theme = useTheme();
  const { contentMax } = useLayout();
  const scrollRef = useRef<ScrollView>(null);
  const positions = useRef<Record<string, number>>({});
  const contentHeight = useRef(0);
  const viewportHeight = useRef(0);
  const initialTarget = useRef(posts[Math.max(0, Math.min(startIndex, posts.length - 1))]?.id);
  const initialized = useRef(false);
  const [visibleId, setVisibleId] = useState(initialTarget.current);
  const [height, setHeight] = useState(0);

  const alignInitialPost = useCallback(() => {
    if (initialized.current || !initialTarget.current) return;
    const target = positions.current[initialTarget.current];
    if (target === undefined || !viewportHeight.current || contentHeight.current < target + viewportHeight.current) return;
    initialized.current = true;
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: target, animated: false }));
  }, []);

  useEffect(() => {
    if (visibleId && !posts.some((post) => post.id === visibleId)) setVisibleId(posts[0]?.id);
  }, [posts, visibleId]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={onClose} style={styles.headerSide} accessibilityRole="button" accessibilityLabel="Close posts">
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
        <ScrollView ref={scrollRef} style={styles.screen} showsVerticalScrollIndicator={false}
          contentContainerStyle={{ alignItems: 'center' }} scrollEventThrottle={100}
          onLayout={(event) => { viewportHeight.current = event.nativeEvent.layout.height; setHeight(event.nativeEvent.layout.height); alignInitialPost(); }}
          onContentSizeChange={(_, nextHeight) => { contentHeight.current = nextHeight; alignInitialPost(); }}
          onScroll={({ nativeEvent }) => {
            if (!initialized.current) return;
            const y = nativeEvent.contentOffset.y;
            const marker = y + nativeEvent.layoutMeasurement.height * 0.35;
            let active = posts[0]?.id;
            for (const post of posts) {
              const position = positions.current[post.id];
              if (position !== undefined && position <= marker) active = post.id;
            }
            setVisibleId(active);
            if (y + nativeEvent.layoutMeasurement.height >= nativeEvent.contentSize.height - 500) onEndReached?.();
          }}>
          {posts.map((post, index) => (
            <View key={post.id} collapsable={false} style={{ width: '100%', maxWidth: contentMax, minHeight: index === posts.length - 1 ? height : undefined }}
              onLayout={(event) => { positions.current[post.id] = event.nativeEvent.layout.y; alignInitialPost(); }}>
              <PostCard post={post} isVisible={post.id === visibleId} onDelete={onDelete} />
            </View>
          ))}
          {loading ? <View style={styles.loading}><ActivityIndicator color={theme.textMuted} /></View> : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 4 },
  headerSide: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  emptyText: { fontSize: 14 },
  loading: { paddingVertical: 16 },
});
