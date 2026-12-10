/**
 * Story viewers — /story/viewers/:storyId (instaclone://story/viewers/123).
 *
 * The full-screen version of the sheet in the viewer: search, follow, and open
 * a profile. The list reads the store, so a `new_view` socket event appears as
 * soon as it lands.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { STORY } from '@/lib/storyTheme';
import { storyTimeAgo } from '@/lib/storyData';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import { go, goBack } from '@/utils/navigation';

export default function StoryViewersScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ storyId?: string; id?: string }>();
  const storyId = typeof params.storyId === 'string' ? params.storyId : typeof params.id === 'string' ? params.id : '';
  const [query, setQuery] = useState('');

  const story = useStoryStore((state) => {
    for (const list of Object.values(state.stories)) {
      const row = list.find((item) => item.id === storyId);
      if (row) return row;
    }
    return null;
  });
  const users = useProfileStore((state) => state.users);
  const followingList = useProfileStore((state) => state.following[state.me]);
  const following = followingList ?? [];
  const toggleFollow = useProfileStore((state) => state.toggleFollow);

  const rows = useMemo(
    () =>
      (story?.viewers ?? []).filter((viewer) =>
        viewer.username.toLowerCase().includes(query.trim().toLowerCase())
      ),
    [query, story?.viewers]
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => goBack('/home')} hitSlop={10} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={STORY.text} />
        </Pressable>
        <Text style={styles.title}>
          {story ? `${story.viewers.length} viewers` : 'Viewers'}
        </Text>
        <View style={{ width: 26 }} />
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={16} color={STORY.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search viewers"
          placeholderTextColor={STORY.muted}
          style={styles.searchInput}
          autoCapitalize="none"
        />
      </View>

      <FlatList
        data={rows}
        keyExtractor={(item) => item.username}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="eye-outline" size={38} color={STORY.muted} />
            <Text style={styles.emptyTitle}>{story ? 'No viewers yet' : 'Story not found'}</Text>
            <Text style={styles.emptyText}>
              {story ? 'Views show here as people watch.' : 'This story may have expired.'}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const user = users[item.username];
          const isFollowing = following.includes(item.username);
          return (
            <Pressable
              onPress={() => go(`/profile/${item.username}`)}
              style={styles.row}
              accessibilityRole="button"
              accessibilityLabel={`Open ${item.username}'s profile`}
            >
              <Avatar source={user?.avatar} name={item.username} size={44} />
              <View style={styles.rowText}>
                <Text style={styles.username}>{item.username}</Text>
                <Text style={styles.meta}>Viewed {storyTimeAgo(item.at)} ago</Text>
              </View>
              <Pressable
                onPress={(event) => {
                  event.stopPropagation();
                  toggleFollow(item.username);
                }}
                style={[styles.follow, isFollowing && styles.following]}
                accessibilityRole="button"
                accessibilityLabel={`${isFollowing ? 'Unfollow' : 'Follow'} ${item.username}`}
              >
                <Text style={styles.followText}>{isFollowing ? 'Following' : 'Follow'}</Text>
              </Pressable>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: STORY.background, paddingHorizontal: 16 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  title: { color: STORY.text, fontSize: 17, fontWeight: '700' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: STORY.input,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 38,
    marginBottom: 10,
  },
  searchInput: { flex: 1, color: STORY.text, fontSize: 14 },
  list: { paddingBottom: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowText: { flex: 1 },
  username: { color: STORY.text, fontSize: 14, fontWeight: '700' },
  meta: { color: STORY.muted, fontSize: 12, marginTop: 2 },
  follow: { backgroundColor: STORY.blue, borderRadius: 8, paddingHorizontal: 16, paddingVertical: 7 },
  following: { backgroundColor: STORY.input },
  followText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  empty: { alignItems: 'center', paddingTop: 70, gap: 6 },
  emptyTitle: { color: STORY.text, fontSize: 16, fontWeight: '700' },
  emptyText: { color: STORY.muted, fontSize: 13 },
});
