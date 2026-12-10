/**
 * Tagged people — /post/:postId/tags
 *   instaclone://post/:postId/tags
 *   https://instaclone.app/post/:postId/tags
 *
 * Saved tags keep an x/y point, so this list also shows where each chip sits on
 * the photo. The signed-in account gets Approve / Remove me for its own tag.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import type { Tag } from '@/lib/mockTags';
import { useProfileStore } from '@/store/profileStore';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { useTagStore } from '@/store/tagStore';
import { go, goBack } from '@/utils/navigation';

export default function PostTagsScreen() {
  const params = useLocalSearchParams<{ postId?: string }>();
  const postId = typeof params.postId === 'string' ? params.postId : '';
  const theme = useTheme();
  const profilePost = useProfileStore((state) => state.posts.find((item) => item.id === postId));
  const cachedPost = useFeedVideoStore((state) => state.cachedPosts[postId]);
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const savedTags = useTagStore((state) => state.tags[postId]) ?? [];
  const approved = useTagStore((state) => state.approved);
  const approveTag = useTagStore((state) => state.approveTag);
  const removeMeFromTag = useTagStore((state) => state.removeMeFromTag);

  const usernames = profilePost?.tagged ?? cachedPost?.taggedUsers ?? [];
  const tags: Tag[] = savedTags.length
    ? savedTags
    : usernames.map((username, index) => ({
        id: `fallback-${username}`,
        userId: users[username]?.id ?? username,
        username,
        avatarUrl: users[username]?.avatar ?? `https://i.pravatar.cc/90?u=${encodeURIComponent(username)}`,
        x: 0.2 + (index % 2) * 0.5,
        y: 0.24 + (Math.floor(index / 2) % 2) * 0.4,
      }));

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack(`/post/${postId}`)}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Tagged people</Text>
        <View style={styles.headerButton} />
      </View>

      <FlatList
        data={tags}
        keyExtractor={(tag) => tag.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          tags.length ? (
            <Text style={[styles.caption, { color: theme.textMuted }]}>
              {tags.length} {tags.length === 1 ? 'person' : 'people'} on this post
            </Text>
          ) : null
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="pricetag-outline" size={42} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No one is tagged in this post.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const user = users[item.username];
          const mine = item.username === me;
          return (
            <View style={[styles.rowWrap, { borderBottomColor: theme.border }]}>
              <Pressable
                onPress={() => go(`/profile/${item.username}`)}
                style={styles.row}
                accessibilityRole="button"
                accessibilityLabel={`Open ${item.username} profile`}>
                <Image source={{ uri: user?.avatar ?? item.avatarUrl }} style={styles.avatar} />
                <View style={styles.rowText}>
                  <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                    {item.username}
                    {mine ? <Text style={{ color: theme.textMuted }}>  You</Text> : null}
                  </Text>
                  <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
                    {user?.displayName ?? item.username}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
              </Pressable>

              {mine ? (
                <View style={styles.actions}>
                  {approved.includes(item.id) ? (
                    <Text style={[styles.approved, { color: theme.textMuted }]}>Tag approved</Text>
                  ) : (
                    <Pressable
                      onPress={() => approveTag(postId, item.id)}
                      style={[styles.action, { borderColor: theme.border }]}
                      accessibilityRole="button"
                      accessibilityLabel="Approve tag">
                      <Text style={[styles.actionText, { color: theme.text }]}>Approve</Text>
                    </Pressable>
                  )}
                  <Pressable
                    onPress={() => removeMeFromTag(postId, item.id)}
                    style={[styles.action, { borderColor: theme.border }]}
                    accessibilityRole="button"
                    accessibilityLabel="Remove me from tag">
                    <Text style={[styles.actionText, { color: theme.danger }]}>Remove me</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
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
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  list: { paddingVertical: 8 },
  caption: { fontSize: 13, paddingHorizontal: 16, paddingVertical: 10 },
  rowWrap: { borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#EFEFEF' },
  rowText: { flex: 1 },
  username: { fontSize: 14, fontWeight: '700' },
  name: { fontSize: 13, marginTop: 1 },
  actions: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 12 },
  action: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  actionText: { fontSize: 13, fontWeight: '600' },
  approved: { fontSize: 13, paddingVertical: 6 },
  empty: { alignItems: 'center', gap: 10, paddingTop: 60 },
  emptyText: { fontSize: 14 },
});
