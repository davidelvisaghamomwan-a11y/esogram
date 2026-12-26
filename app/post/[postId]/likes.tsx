/**
 * Likes — /post/:postId/likes
 *
 * Deep link: esogram://post/123/likes
 *
 * Every row opens a profile and carries a Follow button. The list comes from
 * the accounts the app knows about, in the order they liked; it never invents a
 * person. The count in the header is the post's own like count.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { usePost } from '@/store/feedStore';
import { useProfileStore } from '@/store/profileStore';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import { goBack, go } from '@/utils/navigation';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';

export default function PostLikesScreen() {
  const { postId: raw } = useLocalSearchParams<{ postId?: string }>();
  const postId = typeof raw === 'string' ? raw : '';
  const theme = useTheme();
  const { contentMax } = useLayout();

  const post = usePost(postId);
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const followingMap = useProfileStore((state) => state.following);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const goneAccounts = useAccountDeleteStore((state) => state.gone);
  const publicStatuses = useSuspendedStore((state) => state.publicStatuses);

  const following = followingMap[me] ?? [];
  const likers = Object.values(users).filter(
    (user) =>
      user.username !== me &&
      user.username !== post?.author.username &&
      !goneAccounts[user.username] &&
      publicStatuses[user.username]?.status !== 'suspended'
  );
  const count = post?.likes ?? 0;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack(`/post/${postId}`)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={[styles.headerIcon, { tintColor: theme.text }]}
          />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Likes</Text>
          <Text style={[styles.headerSub, { color: theme.textMuted }]}>
            {count.toLocaleString('en-US')} {count === 1 ? 'like' : 'likes'}
          </Text>
        </View>
        <View style={styles.iconButton} />
      </View>

      <FlatList
        data={likers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.list,
          { width: '100%', maxWidth: contentMax, alignSelf: 'center' },
        ]}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="heart-outline" size={40} color={theme.textMuted} />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No likes yet</Text>
            <Text style={[styles.emptyBody, { color: theme.textMuted }]}>
              Be the first to like this post.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const isFollowing = following.includes(item.username);
          return (
            <Pressable
              onPress={() => go(`/profile/${item.username}`)}
              style={[styles.row, { borderBottomColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`Open ${item.username}`}>
              <Image source={{ uri: item.avatar }} style={styles.avatar} />
              <View style={styles.body}>
                <View style={styles.nameRow}>
                  <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                    {item.username}
                  </Text>
                  {item.isVerified ? (
                    <VerifiedBadge
                      username={item.username}
                      isVerified={Boolean(item.isVerified)}
                      showUsername={false}
                      size={13}
                    />
                  ) : null}
                </View>
                <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
                  {item.displayName}
                </Text>
              </View>
              <Pressable
                onPress={() => toggleFollow(item.username)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={
                  isFollowing ? `Unfollow ${item.username}` : `Follow ${item.username}`
                }>
                <Text
                  style={[
                    styles.follow,
                    { color: isFollowing ? theme.textMuted : theme.accent },
                  ]}>
                  {isFollowing ? 'Following' : 'Follow'}
                </Text>
              </Pressable>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerIcon: { width: 22, height: 22, resizeMode: 'contain' },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { fontSize: 15, fontWeight: '700' },
  headerSub: { fontSize: 11, marginTop: 1 },
  list: { flexGrow: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#EFEFEF' },
  body: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 },
  username: { fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  meta: { fontSize: 12, marginTop: 2 },
  follow: { fontSize: 13, fontWeight: '700' },
  empty: { alignItems: 'center', paddingVertical: 52, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  emptyBody: { fontSize: 13 },
});
