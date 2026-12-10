/**
 * Video post detail — /post/:postId/video
 *
 * Deep links:
 *   instaclone://post/:postId/video
 *   https://instaclone.app/post/:postId/video
 *
 * Opens the same card the feed showed, with the full caption and the comment
 * preview below it. The post is read from the session cache in
 * `feedVideoStore`, because the feed API is paginated and there is no
 * GET /posts/:id in the Worker yet.
 *
 * Related videos: more cards from the same author, using the video poster. A
 * tap opens that video's detail.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { toImageSource } from '@/lib/feed';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { VideoPostCard } from '@/components/VideoPostCard';
import { go, goBack } from '@/utils/navigation';

export default function VideoPostDetailScreen() {
  const params = useLocalSearchParams<{ postId?: string }>();
  const postId = typeof params.postId === 'string' ? params.postId : '';
  const theme = useTheme();
  // One selector before any early return, so the hook order never changes.
  const cachedPosts = useFeedVideoStore((state) => state.cachedPosts);
  const post = cachedPosts[postId];

  if (!post) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <Header />
        <View style={styles.missing}>
          <Ionicons name="videocam-off-outline" size={54} color={theme.textMuted} />
          <Text style={[styles.missingTitle, { color: theme.text }]}>Video not available</Text>
          <Text style={[styles.missingText, { color: theme.textMuted }]}>
            Open this video from the feed first.
          </Text>
          <Pressable
            onPress={() => go('/home')}
            style={[styles.primary, { backgroundColor: theme.accent }]}>
            <Text style={[styles.primaryText, { color: theme.onAccent }]}>Open feed</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const related = Object.values(cachedPosts).filter(
    (item) =>
      item.author.username === post.author.username &&
      item.id !== post.id &&
      item.media.some((media) => media.type === 'video')
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <Header username={post.author.username} />
      <ScrollView contentContainerStyle={styles.content}>
        {/* The card auto-plays, because this screen is the visible surface. */}
        <VideoPostCard post={post} isVisible />

        {related.length ? (
          <View style={styles.related}>
            <Text style={[styles.relatedTitle, { color: theme.text }]}>
              More videos from @{post.author.username}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.relatedRow}>
              {related.map((item) => {
                const media = item.media.find((entry) => entry.type === 'video');
                const poster = media?.thumbnail ?? media?.url;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => go(`/post/${item.id}/video`)}
                    style={styles.relatedCard}
                    accessibilityRole="button"
                    accessibilityLabel={`Open video ${item.id}`}>
                    <View style={[styles.relatedThumb, { backgroundColor: theme.skeleton }]}>
                      {poster ? (
                        <Image
                          source={toImageSource(poster)}
                          style={styles.relatedImage}
                          resizeMode="cover"
                        />
                      ) : null}
                      <View style={styles.relatedBadge}>
                        <Ionicons name="videocam" size={12} color="#FFFFFF" />
                      </View>
                    </View>
                    <Text style={[styles.relatedCaption, { color: theme.textMuted }]} numberOfLines={2}>
                      {item.caption || 'Video'}
                    </Text>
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

function Header({ username }: { username?: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.header, { borderBottomColor: theme.border }]}>
      <Pressable
        onPress={() => goBack('/home')}
        style={styles.headerButton}
        accessibilityRole="button"
        accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={26} color={theme.text} />
      </Pressable>
      <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
        {username ? `Video by ${username}` : 'Video'}
      </Text>
      <View style={styles.headerButton} />
    </View>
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
  related: { paddingTop: 18, paddingBottom: 8 },
  relatedTitle: { fontSize: 14, fontWeight: '700', paddingHorizontal: 12, marginBottom: 10 },
  relatedRow: { gap: 10, paddingHorizontal: 12 },
  relatedCard: { width: 120, gap: 5 },
  relatedThumb: { width: 120, height: 150, borderRadius: 8, overflow: 'hidden' },
  relatedImage: { width: '100%', height: '100%' },
  relatedBadge: {
    position: 'absolute',
    right: 6,
    top: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  relatedCaption: { fontSize: 11, lineHeight: 15 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 32 },
  missingTitle: { fontSize: 18, fontWeight: '700' },
  missingText: { fontSize: 14, textAlign: 'center' },
  primary: { borderRadius: 8, paddingHorizontal: 18, paddingVertical: 10, marginTop: 8 },
  primaryText: { fontSize: 14, fontWeight: '700' },
});
