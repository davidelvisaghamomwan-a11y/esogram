/**
 * Share a post — /post/:postId/share
 *
 * Kept for deep links and for a post opened from a DM card. The feed itself no
 * longer opens this route: its share button shows the same sheet over the feed.
 *
 * The post stays visible behind the sheet, so the person can see what they are
 * sending.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { PostShareSheet } from '@/components/posts/PostShareSheet';
import { toImageSource } from '@/lib/feed';
import { usePost } from '@/store/feedStore';
import { useProfileStore } from '@/store/profileStore';
import { goBack } from '@/utils/navigation';

export default function SharePostScreen() {
  const { postId: raw } = useLocalSearchParams<{ postId?: string }>();
  const postId = typeof raw === 'string' ? raw : '';
  const insets = useSafeAreaInsets();
  const post = usePost(postId);
  const users = useProfileStore((state) => state.users);

  return (
    <View style={styles.screen}>
      {post ? (
        <View style={styles.preview}>
          <Image source={toImageSource(post.image)} style={styles.previewImage} resizeMode="contain" />
          <View style={[styles.topRow, { paddingTop: insets.top + 4 }]}>
            <Pressable
              onPress={() => goBack(`/post/${postId}`)}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Close share">
              <Ionicons name="chevron-down" size={26} color="#FFFFFF" />
            </Pressable>
            <View style={styles.authorRow}>
              <Avatar
                source={users[post.author.username]?.avatar}
                name={post.author.username}
                size={30}
              />
              <Text style={styles.author} numberOfLines={1}>
                {post.author.username}
              </Text>
            </View>
            <View style={styles.iconButton} />
          </View>
          {post.caption ? (
            <View style={styles.captionWrap}>
              <Text style={styles.caption} numberOfLines={2}>
                {post.caption}
              </Text>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.preview} />
      )}

      {post ? <PostShareSheet post={post} visible onClose={() => goBack(`/post/${postId}`)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  preview: { flex: 1, minHeight: 260, backgroundColor: '#FFFFFF' },
  previewImage: { width: '100%', height: '100%' },
  topRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  author: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    textShadowColor: '#000000',
    textShadowRadius: 4,
  },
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
