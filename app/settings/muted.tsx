/**
 * Muted accounts — /settings/muted
 *
 * Deep links:
 *   instaclone://settings/muted
 *   https://instaclone.app/settings/muted
 *
 * Sub-links:
 *   All / Stories / Posts / Notes tabs
 *   row tap        -> /profile/:username/mute
 *   Unmute         -> sheet with Unmute Stories / Posts / Notes / All
 *   long press     -> Unmute All / Unfollow / Block / View Profile
 *   Find People    -> /explore/people
 *
 * A mute is silent. The other account is never told, the follow stays, and
 * they can still see your posts and send you a DM.
 */
import { useMemo, useState } from 'react';
import {
  FlatList,
  LayoutAnimation,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import {
  MUTE_INFO,
  muteSummary,
  type MuteTab,
  type MutedUser,
} from '@/data/mockBlockedMuted';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useProfileStore } from '@/store/profileStore';
import {
  BlockMuteInfoCard,
  EmptyBlockMute,
  MutedAccountRow,
  MutedTabs,
} from '@/components/settings/BlockMuteRows';
import { ListRow, Notice, ScreenHeader, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function MutedScreen() {
  const theme = useTheme();
  const muted = useBlockMuteStore((state) => state.muted);
  const unmuteKind = useBlockMuteStore((state) => state.unmuteKind);
  const unmuteUser = useBlockMuteStore((state) => state.unmuteUser);
  const refresh = useBlockMuteStore((state) => state.refresh);
  const refreshing = useBlockMuteStore((state) => state.refreshing);
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const { notice, show } = useNotice();
  const [tab, setTab] = useState<MuteTab>('all');
  const [unmuteFor, setUnmuteFor] = useState<MutedUser | null>(null);
  const [sheetFor, setSheetFor] = useState<MutedUser | null>(null);

  const rows = useMemo(() => {
    if (tab === 'stories') return muted.filter((row) => row.muteStory);
    if (tab === 'posts') return muted.filter((row) => row.mutePosts);
    if (tab === 'notes') return muted.filter((row) => row.muteNotes);
    return muted;
  }, [muted, tab]);

  const unmuteOne = (user: MutedUser, kind: 'stories' | 'posts' | 'notes') => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    unmuteKind(user.username, kind);
    setUnmuteFor(null);
    const left =
      (kind === 'stories' ? false : user.muteStory) ||
      (kind === 'posts' ? false : user.mutePosts) ||
      (kind === 'notes' ? false : user.muteNotes) ||
      user.muteMessages ||
      user.muteBroadcast;
    show(left ? `Unmuted ${kind} from @${user.username}` : `Unmuted @${user.username}`);
  };

  const unmuteAll = (user: MutedUser) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    unmuteUser(user.username);
    setUnmuteFor(null);
    setSheetFor(null);
    show(`Unmuted @${user.username}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title="Muted"
        right={<Text style={[styles.count, { color: theme.textMuted }]}>{muted.length}</Text>}
      />

      <FlatList
        data={rows}
        keyExtractor={(item) => item.username}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.textMuted}
          />
        }
        ListHeaderComponent={
          <View>
            <BlockMuteInfoCard icon="notifications-off-outline" text={MUTE_INFO} />
            <MutedTabs active={tab} onChange={setTab} />
          </View>
        }
        ListEmptyComponent={
          muted.length === 0 ? (
            <EmptyBlockMute
              icon="notifications-off-outline"
              title="You haven't muted anyone"
              text="Mute a person from their profile, a post or a story. They won't know."
              actionLabel="Find People"
              onAction={() => go('/explore/people')}
            />
          ) : (
            <View style={styles.noResults}>
              <Text style={[styles.noResultsText, { color: theme.textMuted }]}>
                No one is muted for {tab}.
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <MutedAccountRow
            user={item}
            name={users[item.username]?.displayName ?? item.name}
            avatar={users[item.username]?.avatar ?? item.avatarUrl}
            verified={users[item.username]?.isVerified}
            onPress={() => go(`/profile/${item.username}/mute`)}
            onLongPress={() => setSheetFor(item)}
            onUnmute={() => setUnmuteFor(item)}
          />
        )}
        ListFooterComponent={
          muted.length ? (
            <Text style={[styles.footer, { color: theme.textMuted }]}>
              Muting hides their content from you only. They still follow you, you still follow
              them, and they can still message you.
            </Text>
          ) : null
        }
      />

      <Notice message={notice} />

      {/* Unmute sheet: one switch at a time, or all of them. */}
      <Sheet
        visible={unmuteFor !== null}
        onClose={() => setUnmuteFor(null)}
        title={unmuteFor ? `Unmute @${unmuteFor.username}` : undefined}>
        {unmuteFor?.muteStory ? (
          <ListRow
            title="Unmute Stories"
            icon="albums-outline"
            onPress={() => unmuteOne(unmuteFor, 'stories')}
          />
        ) : null}
        {unmuteFor?.mutePosts ? (
          <ListRow
            title="Unmute Posts"
            icon="grid-outline"
            onPress={() => unmuteOne(unmuteFor, 'posts')}
          />
        ) : null}
        {unmuteFor?.muteNotes ? (
          <ListRow
            title="Unmute Notes"
            icon="chatbox-ellipses-outline"
            onPress={() => unmuteOne(unmuteFor, 'notes')}
          />
        ) : null}
        <ListRow
          title="Unmute All"
          icon="notifications-outline"
          onPress={() => {
            if (unmuteFor) unmuteAll(unmuteFor);
          }}
        />
        <ListRow title="Cancel" onPress={() => setUnmuteFor(null)} />
      </Sheet>

      {/* Long press: the stronger actions stay below the quiet ones. */}
      <Sheet
        visible={sheetFor !== null}
        onClose={() => setSheetFor(null)}
        title={sheetFor ? `@${sheetFor.username}` : undefined}>
        <ListRow
          title="Unmute All"
          subtitle={sheetFor ? muteSummary(sheetFor) : undefined}
          icon="notifications-outline"
          onPress={() => {
            if (sheetFor) unmuteAll(sheetFor);
          }}
        />
        <ListRow
          title={
            sheetFor && (following[me] ?? []).includes(sheetFor.username)
              ? 'Unfollow'
              : 'Follow'
          }
          icon="person-remove-outline"
          onPress={() => {
            const username = sheetFor?.username;
            setSheetFor(null);
            if (!username) return;
            toggleFollow(username);
            show(
              (following[me] ?? []).includes(username)
                ? `Unfollowed @${username}`
                : `Following @${username}`
            );
          }}
        />
        <ListRow
          title="Block"
          subtitle="They cannot see your profile or message you"
          icon="ban-outline"
          destructive
          onPress={() => {
            const username = sheetFor?.username;
            setSheetFor(null);
            if (username) go(`/profile/${username}/block`);
          }}
        />
        <ListRow
          title="View Profile"
          icon="person-outline"
          onPress={() => {
            const username = sheetFor?.username;
            setSheetFor(null);
            if (username) go(`/profile/${username}`);
          }}
        />
        <ListRow title="Cancel" onPress={() => setSheetFor(null)} />
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  count: { fontSize: 14, fontWeight: '600' },
  listContent: { paddingBottom: 40 },
  noResults: { padding: 32, alignItems: 'center' },
  noResultsText: { fontSize: 14, textAlign: 'center' },
  footer: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    paddingHorizontal: 28,
    paddingTop: 18,
  },
});
