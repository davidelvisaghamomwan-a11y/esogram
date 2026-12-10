/**
 * Full detail for a photo card that came from the feed.
 *
 * The feed API is paginated and there is no GET /posts/:id yet, so a
 * `/post/:postId` link reads the card that the feed cached in
 * `feedVideoStore.cachedPosts`. This screen shows the same card (header,
 * carousel, tags, actions, caption) and a "More posts from @user" row.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { FeedPost } from '@/lib/feed';
import { toImageSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { PostCard } from './PostCard';
import { go, goBack } from '@/utils/navigation';

export function FeedPhotoDetail({ post }: { post: FeedPost }) {
  const theme = useTheme();
  const cachedPosts = useFeedVideoStore((state) => state.cachedPosts);
  const related = Object.values(cachedPosts).filter(
    (item) =>
      item.author.username === post.author.username &&
      item.id !== post.id &&
      item.media.some((media) => media.type === 'image')
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/home')}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Post</Text>
        <View style={styles.headerButton} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <PostCard post={post} isVisible />

        {related.length ? (
          <View style={styles.related}>
            <Text style={[styles.relatedTitle, { color: theme.text }]}>
              More posts from @{post.author.username}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.relatedRow}>
              {related.map((item) => {
                const media = item.media.find((entry) => entry.type === 'image');
                const thumb = media?.thumbnail ?? media?.url;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => go(`/post/${item.id}`)}
                    style={styles.relatedCard}
                    accessibilityRole="button"
                    accessibilityLabel={`Open post ${item.id}`}>
                    {thumb ? (
                      <Image source={toImageSource(thumb)} style={styles.relatedImage} resizeMode="cover" />
                    ) : (
                      <View style={[styles.relatedImage, { backgroundColor: theme.skeleton }]} />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </ScrollView>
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
  content: { paddingBottom: 40 },
  related: { paddingTop: 18 },
  relatedTitle: { fontSize: 14, fontWeight: '700', paddingHorizontal: 12, marginBottom: 10 },
  relatedRow: { gap: 8, paddingHorizontal: 12 },
  relatedCard: { width: 120 },
  relatedImage: { width: 120, height: 120, borderRadius: 6, backgroundColor: '#EFEFEF' },
});
