/**
 * Comment likes — /comments/:commentId/likes
 *
 * Deep link: instaclone://comments/456/likes
 *
 * Who liked a comment, with a Follow button on each stranger and a tap that
 * opens the profile. The list is real: it reads `likedBy` from the comment
 * store, so a heart tapped in the sheet appears here at once.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { commentById, useCommentStore } from '@/store/commentStore';
import { useProfileStore } from '@/store/profileStore';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import { go, goBack } from '@/utils/navigation';

export default function CommentLikesScreen() {
  const { commentId: raw } = useLocalSearchParams<{ commentId?: string }>();
  const commentId = typeof raw === 'string' ? raw : '';
  const theme = useTheme();

  const comments = useCommentStore((state) => state.comments);
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const goneAccounts = useAccountDeleteStore((state) => state.gone);
  const publicStatuses = useSuspendedStore((state) => state.publicStatuses);

  const comment = commentById(comments, commentId);
  const likers = (comment?.likedBy ?? []).filter(
    (username) =>
      !goneAccounts[username] && publicStatuses[username]?.status !== 'suspended'
  );
  const myFollowing = following[me] ?? [];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/home')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={24} color={theme.text} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={[styles.title, { color: theme.text }]}>Likes</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            {likers.length} {likers.length === 1 ? 'like' : 'likes'}
          </Text>
        </View>
        <View style={styles.iconButton} />
      </View>

      {comment ? (
        <Text style={[styles.quote, { color: theme.textMuted }]} numberOfLines={2}>
          “{comment.text}”
        </Text>
      ) : null}

      <ScrollView contentContainerStyle={styles.list}>
        {likers.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="heart-outline" size={30} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>No likes yet.</Text>
          </View>
        ) : (
          likers.map((username) => {
            const user = users[username];
            const followed = myFollowing.includes(username);
            return (
              <Pressable
                key={username}
                onPress={() => go(`/profile/${username}`)}
                style={[styles.row, { borderBottomColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={`Open ${username}`}>
                <Image
                  source={{ uri: user?.avatar ?? `https://picsum.photos/seed/${username}/80/80` }}
                  style={styles.avatar}
                />
                <View style={styles.rowBody}>
                  <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                    {username}
                  </Text>
                  <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
                    {user?.displayName ?? 'On Instagram'}
                  </Text>
                </View>
                {username === me ? (
                  <Text style={[styles.you, { color: theme.textMuted }]}>You</Text>
                ) : (
                  <Pressable
                    onPress={() => toggleFollow(username)}
                    style={[
                      styles.follow,
                      followed
                        ? { backgroundColor: theme.surface, borderColor: theme.border }
                        : { backgroundColor: theme.accent, borderColor: theme.accent },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={followed ? `Unfollow ${username}` : `Follow ${username}`}>
                    <Text
                      style={[
                        styles.followText,
                        { color: followed ? theme.text : '#FFFFFF' },
                      ]}>
                      {followed ? 'Following' : 'Follow'}
                    </Text>
                  </Pressable>
                )}
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, alignItems: 'center' },
  title: { fontSize: 15, fontWeight: '700' },
  subtitle: { fontSize: 11, marginTop: 1 },
  quote: { fontSize: 12, lineHeight: 17, paddingHorizontal: 16, paddingTop: 12, fontStyle: 'italic' },
  list: { paddingVertical: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 56,
  },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#EFEFEF' },
  rowBody: { flex: 1, minWidth: 0 },
  username: { fontSize: 13, fontWeight: '700' },
  name: { fontSize: 12, marginTop: 2 },
  you: { fontSize: 12, fontWeight: '600' },
  follow: {
    minHeight: 32,
    minWidth: 88,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followText: { fontSize: 13, fontWeight: '700' },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 48 },
  emptyText: { fontSize: 13 },
});
