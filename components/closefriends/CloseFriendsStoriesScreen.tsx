/**
 * Close Friends stories.
 *
 * Route: /story/close-friends
 * Deep link: instaclone://story/close-friends
 *
 * Shows only the accounts whose Close Friends list includes the signed-in
 * account, plus the owner's own close story. Any other row would leak the
 * private ring, so the filter uses the same privacy rule as the viewer.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { storyTimeAgo, type Story } from '@/lib/storyData';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import { canSeeCloseFriendsContent } from '@/store/closeFriendsStore';
import { ScreenHeader, PrimaryButton } from '@/components/profile/ui';
import { CloseFriendAvatar, CloseFriendStar } from './ui';
import { go, goBack } from '@/utils/navigation';

type Row = {
  username: string;
  name: string;
  avatar: string;
  stories: Story[];
  latest: Story;
};

export function CloseFriendsStoriesScreen() {
  const theme = useTheme();
  const { gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const stories = useStoryStore((state) => state.stories);

  const rows: Row[] = Object.entries(stories)
    .map(([username, list]) => {
      const close = list.filter((story) => story.audience === 'close_friends');
      const latest = close.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )[0];
      const user = users[username];
      if (!latest || !user) return null;
      return {
        username,
        name: user.displayName,
        avatar: user.avatar,
        stories: close,
        latest,
      };
    })
    .filter((row): row is Row => Boolean(row))
    .filter((row) => canSeeCloseFriendsContent(row.username, me))
    .sort(
      (a, b) => new Date(b.latest.createdAt).getTime() - new Date(a.latest.createdAt).getTime()
    );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title="Close Friends"
        subtitle={rows.length ? `${rows.length} with a close story` : 'Green ring stories'}
        onBack={() => goBack('/home')}
        right={
          <View style={[styles.star, { backgroundColor: theme.closeFriendBg }]}>
            <CloseFriendStar size={17} />
          </View>
        }
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 34 }}>
        <View style={[styles.info, { backgroundColor: theme.closeFriendBg }]}>
          <Ionicons name="star" size={16} color={theme.closeFriend} />
          <Text style={[styles.infoText, { color: theme.text }]}>
            These stories are shared with a small list. A green ring means you are on it.
          </Text>
        </View>

        {rows.map((row) => {
          const isMine = row.username === me;
          return (
            <Pressable
              key={row.username}
              onPress={() => go(`/story/${encodeURIComponent(row.username)}`)}
              style={[styles.row, { borderBottomColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`Open ${isMine ? 'your' : `${row.username}'s`} Close Friends story`}>
              <CloseFriendAvatar avatar={row.avatar} size={52} />
              <View style={styles.text}>
                <View style={styles.nameRow}>
                  <Text style={[styles.handle, { color: theme.text }]} numberOfLines={1}>
                    {isMine ? 'Your Close Friends story' : row.username}
                  </Text>
                  <CloseFriendStar size={13} />
                </View>
                <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
                  {isMine ? row.name : `${row.name} · ${row.stories.length} ${row.stories.length === 1 ? 'story' : 'stories'}`}
                </Text>
                <Text style={[styles.meta, { color: theme.closeFriend }]} numberOfLines={1}>
                  Close Friends · {storyTimeAgo(row.latest.createdAt)} ago
                </Text>
              </View>
              {row.latest.image ? (
                <Image
                  source={{ uri: row.latest.image }}
                  style={[styles.thumb, { backgroundColor: theme.skeleton }]}
                />
              ) : (
                <View
                  style={[
                    styles.thumb,
                    styles.thumbFallback,
                    { backgroundColor: row.latest.background ?? theme.closeFriendBg },
                  ]}>
                  <Ionicons name="star" size={18} color={theme.closeFriend} />
                </View>
              )}
            </Pressable>
          );
        })}

        {!rows.length ? (
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { borderColor: theme.closeFriend }]}>
              <Ionicons name="star-outline" size={36} color={theme.closeFriend} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No Close Friends stories</Text>
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              When you or a close friend share a story with the green audience, it appears here.
            </Text>
            <PrimaryButton label="Open Close Friends" onPress={() => go('/settings/close-friends')} />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  star: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  info: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginTop: 14,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  infoText: { flex: 1, fontSize: 12, lineHeight: 17 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  handle: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  meta: { fontSize: 12, marginTop: 2 },
  thumb: { width: 44, height: 58, borderRadius: 6 },
  thumbFallback: { alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', paddingTop: 54, paddingHorizontal: 28, gap: 10 },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 14, lineHeight: 19, textAlign: 'center', marginBottom: 4 },
});
