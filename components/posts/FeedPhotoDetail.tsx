/**
 * Full detail for a photo card that came from the feed.
 *
 * The feed API is paginated and there is no GET /posts/:id yet, so a
 * `/post/:postId` link reads the card that the feed cached in
 * `feedVideoStore.cachedPosts`. This screen shows the same card (header,
 * carousel, tags, actions, caption).
 */
import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { FeedPost } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { PostCard } from './PostCard';
import { goBack } from '@/utils/navigation';

export function FeedPhotoDetail({ post }: { post: FeedPost }) {
  const theme = useTheme();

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
});
