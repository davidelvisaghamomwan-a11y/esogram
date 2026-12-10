/**
 * Viewers sheet for your own story.
 *
 * Slides up from the bottom, searches the list and shows who followed back.
 * The count comes from the store, so a `new_view` socket event updates the
 * list while the sheet is open.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Avatar } from '@/components/Avatar';
import { STORY } from '@/lib/storyTheme';
import { storyTimeAgo, type Story } from '@/lib/storyData';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import { go } from '@/utils/navigation';

type Props = {
  story: Story | null;
  visible: boolean;
  onClose: () => void;
};

export function StoryViewersSheet({ story, visible, onClose }: Props) {
  const [query, setQuery] = useState('');
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const followingList = useProfileStore((state) => state.following[state.me]);
  const following = followingList ?? [];
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const liveStory = useStoryStore((state) =>
    story ? state.stories[story.username]?.find((item) => item.id === story.id) ?? null : null
  );

  const viewers = useMemo(
    () => liveStory?.viewers ?? story?.viewers ?? [],
    [liveStory?.viewers, story?.viewers]
  );
  const rows = useMemo(
    () =>
      viewers.filter((viewer) =>
        viewer.username.toLowerCase().includes(query.trim().toLowerCase())
      ),
    [query, viewers]
  );

  const openProfile = (username: string) => {
    onClose();
    setTimeout(() => go(`/profile/${username}`), 120);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close viewers" />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text style={styles.title}>
            {viewers.length} {viewers.length === 1 ? 'viewer' : 'viewers'}
          </Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={STORY.text} />
          </Pressable>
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
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="eye-outline" size={34} color={STORY.muted} />
              <Text style={styles.emptyTitle}>{query ? 'No viewer found' : 'No viewers yet'}</Text>
              <Text style={styles.emptyText}>
                {query ? 'Try another name.' : 'Views show here as people watch your story.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const user = users[item.username];
            const isFollowing = following.includes(item.username);
            return (
              <Pressable
                onPress={() => openProfile(item.username)}
                accessibilityRole="button"
                accessibilityLabel={`Open ${item.username}'s profile`}
                style={styles.row}
              >
                <Avatar source={user?.avatar} name={item.username} size={44} />
                <View style={styles.rowText}>
                  <Text style={styles.username}>{item.username}</Text>
                  <Text style={styles.meta}>Viewed {storyTimeAgo(item.at)} ago</Text>
                </View>
                {item.username !== me ? (
                  <Pressable
                    onPress={(event) => {
                      event.stopPropagation();
                      toggleFollow(item.username);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${isFollowing ? 'Unfollow' : 'Follow'} ${item.username}`}
                    style={[styles.follow, isFollowing && styles.following]}
                  >
                    <Text style={[styles.followText, isFollowing && styles.followingText]}>
                      {isFollowing ? 'Following' : 'Follow'}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={styles.you}>You</Text>
                )}
              </Pressable>
            );
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  sheet: {
    height: '72%',
    backgroundColor: STORY.sheet,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#5A5A5A',
    marginTop: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  title: {
    color: STORY.text,
    fontSize: 15,
    fontWeight: '700',
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: STORY.input,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 38,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    color: STORY.text,
    fontSize: 14,
  },
  list: {
    paddingBottom: 32,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  rowText: {
    flex: 1,
  },
  username: {
    color: STORY.text,
    fontSize: 14,
    fontWeight: '700',
  },
  meta: {
    color: STORY.muted,
    fontSize: 12,
    marginTop: 2,
  },
  follow: {
    backgroundColor: STORY.blue,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  following: {
    backgroundColor: STORY.input,
  },
  followText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  followingText: {
    color: '#FFFFFF',
  },
  you: {
    color: STORY.muted,
    fontSize: 13,
  },
  empty: {
    alignItems: 'center',
    paddingTop: 40,
    gap: 6,
  },
  emptyTitle: {
    color: STORY.text,
    fontSize: 15,
    fontWeight: '700',
  },
  emptyText: {
    color: STORY.muted,
    fontSize: 13,
    textAlign: 'center',
  },
});
