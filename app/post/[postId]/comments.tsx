/**
 * Comments — /post/:postId/comments
 *
 * Deep link: esogram://post/123/comments
 *            https://esogram.app/post/123/comments
 *
 * The post stays visible above the sheet, which is the point of the overlay:
 * you read the photo and the thread together, and a close tap returns to the
 * post. Every action lives in `components/CommentSheet.tsx`, so the sheet on a
 * feed card, this screen and the replies screen behave the same.
 *
 * Sub-links from here:
 *   /post/:postId/comments/:commentId/replies   full reply thread
 *   /comments/:commentId/likes                  who liked a comment
 *   /comments/:commentId/report                 report a comment
 *   /post/:postId/comment-settings              owner settings
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { CommentSheet } from '@/components/CommentSheet';
import { useProfileStore } from '@/store/profileStore';
import { usePost } from '@/store/feedStore';
import { goBack } from '@/utils/navigation';

export default function PostCommentsScreen() {
  const { postId: raw, commentId: rawCommentId } = useLocalSearchParams<{ postId?: string; commentId?: string }>();
  const postId = typeof raw === 'string' ? raw : '';
  const highlightCommentId = typeof rawCommentId === 'string' ? rawCommentId : undefined;
  const theme = useTheme();
  const post = usePost(postId);
  const local = useProfileStore((state) => state.posts.find((item) => item.id === postId));
  const users = useProfileStore((state) => state.users);

  const author = local?.username ?? post?.author.username;
  // A post opened from the feed has its media only in the feed copy; videos use their poster.
  const feedImage = post?.image;
  const feedUri =
    typeof feedImage === 'string' ? feedImage : feedImage && typeof feedImage === 'object' ? feedImage.uri : undefined;
  const localImage = local?.image;
  const image = typeof localImage === 'string' ? localImage : feedUri;
  const caption = local?.caption ?? post?.caption;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      {/* The post behind the sheet: photo, author and caption. */}
      <View style={styles.postArea}>
        {image ? (
          <Image source={{ uri: image }} style={styles.image} resizeMode="cover" />
        ) : (
          <View style={[styles.image, { backgroundColor: theme.skeleton }]} />
        )}
        <View style={[styles.postTop, { backgroundColor: 'rgba(0,0,0,0.35)' }]}>
          <Pressable
            onPress={() => goBack(`/post/${postId}`)}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Close comments">
            <Ionicons name="chevron-down" size={24} color="#FFFFFF" />
          </Pressable>
          {author ? (
            <View style={styles.authorRow}>
              <Image source={{ uri: users[author]?.avatar }} style={styles.avatar} />
              <Text style={styles.author}>@{author}</Text>
            </View>
          ) : null}
          <View style={styles.iconButton} />
        </View>
        {caption ? (
          <View style={styles.captionWrap}>
            <Text style={styles.caption} numberOfLines={2}>
              {caption}
            </Text>
          </View>
        ) : null}
      </View>

      <CommentSheet
        postId={postId}
        postAuthor={author}
        inline
        commentCount={post?.comments?.length ?? 0}
        fallbackComments={post?.comments}
        highlightCommentId={highlightCommentId}
        onClose={() => goBack(`/post/${postId}`)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  postArea: { height: '32%', minHeight: 160, maxHeight: 340 },
  image: { width: '100%', height: '100%' },
  postTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    minHeight: 48,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: '#FFFFFF' },
  author: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  captionWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  caption: { color: '#FFFFFF', fontSize: 12, lineHeight: 17 },
});
