/**
 * Mutual followers.
 *
 * Routes:
 *   /profile/:username/mutual                        esogram://profile/alex_travels/mutual
 *   https://esogram.app/profile/alex_travels/mutual
 *
 * A row is mutual when the signed-in account and the profile both follow it.
 * The list reads the one follow graph, so a Follow or Unfollow here updates the
 * profile, the follower lists and the feed at the same time.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  buildMutualUsers,
  formatMutualProof,
  type MutualUser,
} from '@/data/mockCloseFriends';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { usePrivateStore } from '@/store/privateStore';
import { useProfileStore } from '@/store/profileStore';
import { useFollowStore } from '@/store/followStore';
import { FollowStateButton } from '@/components/follow/ui';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import {
  Empty,
  ListRow,
  PrimaryButton,
  ScreenHeader,
  Sheet,
  Notice,
  useNotice,
} from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

export function MutualListScreen() {
  const params = useLocalSearchParams<{ username?: string }>();
  const theme = useTheme();
  const { gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  const blocked = useProfileStore((state) => state.blocked);
  const requested = usePrivateStore((state) => state.requested);
  const cancelRequest = usePrivateStore((state) => state.cancelRequest);
  const followUser = useFollowStore((state) => state.followUser);
  const unfollowUser = useFollowStore((state) => state.unfollowUser);
  const blockUser = useFollowStore((state) => state.blockUser);
  const muteUser = useFollowStore((state) => state.muteUser);

  const username =
    typeof params.username === 'string' && params.username ? params.username : me;
  const account = users[username];
  const isMe = username === me;
  const isFollowingAccount = (following[me] ?? []).includes(username);
  const canView = Boolean(account) && (isMe || !account?.isPrivate || isFollowingAccount);

  const searchRef = useRef<TextInput>(null);
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [visible, setVisible] = useState(20);
  const [actionRow, setActionRow] = useState<MutualUser | null>(null);
  const { notice, show } = useNotice();

  const rows = useMemo(
    () =>
      account
        ? buildMutualUsers({ me, other: username, users, following, requested, blocked })
        : [],
    [account, blocked, following, me, requested, users, username]
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(
      (row) =>
        row.username.toLowerCase().includes(needle) ||
        row.name.toLowerCase().includes(needle)
    );
  }, [query, rows]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await new Promise((resolve) => setTimeout(resolve, 450));
    setRefreshing(false);
  }, []);

  const doUnfollow = (row: MutualUser) => {
    unfollowUser(row.username);
    show(`Unfollowed @${row.username}`);
  };

  const confirmUnfollow = (row: MutualUser) => {
    Alert.alert(`Unfollow @${row.username}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unfollow', style: 'destructive', onPress: () => doUnfollow(row) },
    ]);
  };

  const confirmBlock = (row: MutualUser) => {
    Alert.alert(
      `Block @${row.username}?`,
      'They cannot find your profile, posts or stories. Both follow edges are removed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: () => {
            blockUser(row.username);
            setActionRow(null);
            show(`Blocked @${row.username}`);
          },
        },
      ]
    );
  };

  const primaryAction = (row: MutualUser) => {
    if (row.username === me) return;
    if (row.isRequested) {
      Alert.alert(`Cancel the request to @${row.username}?`, 'They will not be told.', [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Cancel request',
          style: 'destructive',
          onPress: () => {
            void cancelRequest(row.username);
            show('Follow request cancelled');
          },
        },
      ]);
      return;
    }
    if (row.isFollowing) {
      setActionRow(row);
      return;
    }
    const result = followUser(row.username);
    if (result === 'requested') show(`Follow request sent to @${row.username}`);
    if (result === 'following') show(`Following @${row.username}`);
  };

  if (!account) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Mutual Followers" onBack={() => goBack('/profile')} />
        <Empty text="This account does not exist." />
      </SafeAreaView>
    );
  }

  if (!canView) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader
          title="Mutual Followers"
          subtitle={`@${username}`}
          onBack={() => goBack(`/profile/${username}`)}
        />
        <View style={styles.gate}>
          <Ionicons name="lock-closed-outline" size={36} color={theme.textMuted} />
          <Text style={[styles.gateTitle, { color: theme.text }]}>Follow to see mutual followers</Text>
          <Text style={[styles.gateText, { color: theme.textMuted }]}>
            @{username} has a private account. Follow them first.
          </Text>
          <FollowStateButton
            state={requested.includes(username) ? 'requested' : 'follow'}
            onPress={() => {
              const result = followUser(username);
              if (result === 'requested') show('Follow request sent');
            }}
          />
        </View>
        <Notice message={notice} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title="Mutual Followers"
        subtitle={`${rows.length} ${rows.length === 1 ? 'person' : 'people'}`}
        onBack={() => goBack(`/profile/${username}`)}
        right={
          <Pressable
            onPress={() => searchRef.current?.focus()}
            style={styles.headerButton}
            accessibilityRole="button"
            accessibilityLabel="Search mutual followers">
            <Ionicons name="search" size={21} color={theme.text} />
          </Pressable>
        }
      />

      <View
        style={[
          styles.searchWrap,
          { borderColor: theme.border, backgroundColor: theme.skeleton },
        ]}>
        <Ionicons name="search" size={17} color={theme.textMuted} />
        <TextInput
          ref={searchRef}
          value={query}
          onChangeText={setQuery}
          placeholder="Search mutual followers"
          placeholderTextColor={theme.textMuted}
          style={[styles.search, { color: theme.text }]}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Search mutual followers"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={17} color={theme.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={filtered.slice(0, visible)}
        keyExtractor={(item) => item.username}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.list, { paddingHorizontal: gutter }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={theme.textMuted}
          />
        }
        onEndReached={() => {
          if (visible < filtered.length) setVisible((count) => count + 20);
        }}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => (
          <View style={[styles.row, { borderBottomColor: theme.border }]}>
            <Pressable
              onPress={() => go(`/profile/${item.username}`)}
              onLongPress={() => item.username !== me && setActionRow(item)}
              delayLongPress={280}
              style={styles.person}
              accessibilityRole="button"
              accessibilityLabel={`Open ${item.username}`}>
              <Image source={{ uri: item.avatarUrl }} style={[styles.avatar, { backgroundColor: theme.skeleton }]} />
              <View style={styles.personText}>
                <View style={styles.nameRow}>
                  <Text style={[styles.handle, { color: theme.text }]} numberOfLines={1}>
                    {item.username}
                  </Text>
                  <VerifiedBadge
                    username={item.username}
                    isVerified={item.isVerified}
                    showUsername={false}
                    size={13}
                  />
                </View>
                <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
                  {item.username === me
                    ? 'You'
                    : (following[item.username] ?? []).includes(me)
                      ? 'Follows you'
                      : formatMutualProof(item.mutualNames, item.mutualCount)}
                </Text>
              </View>
            </Pressable>
            {item.username === me ? (
              <Text style={[styles.you, { color: theme.textMuted }]}>You</Text>
            ) : (
              <FollowStateButton
                state={item.isRequested ? 'requested' : item.isFollowing ? 'following' : 'follow'}
                onPress={() => primaryAction(item)}
                accessibilityLabel={
                  item.isRequested
                    ? `Requested ${item.username}, manage request`
                    : item.isFollowing
                      ? `Following ${item.username}, manage`
                      : `Follow ${item.username}`
                }
                compact
              />
            )}
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { borderColor: theme.border }]}>
              <Ionicons name="people-outline" size={35} color={theme.textMuted} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              {query.trim() ? `No results for '${query.trim()}'` : 'No mutual followers'}
            </Text>
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              {query.trim()
                ? 'Try another name or username.'
                : isMe
                  ? 'Follow accounts and they appear here when they follow you back.'
                  : `You and @${username} don't follow anyone in common`}
            </Text>
            {!query.trim() ? (
              <PrimaryButton label="Find People" onPress={() => go('/explore/people')} />
            ) : null}
          </View>
        }
      />

      <Sheet
        visible={Boolean(actionRow)}
        onClose={() => setActionRow(null)}
        title={actionRow ? `@${actionRow.username}` : undefined}>
        <ListRow
          title="View profile"
          icon="person-outline"
          onPress={() => {
            const handle = actionRow?.username;
            setActionRow(null);
            if (handle) go(`/profile/${handle}`);
          }}
        />
        <ListRow
          title="Send message"
          icon="paper-plane-outline"
          onPress={() => {
            const handle = actionRow?.username;
            setActionRow(null);
            if (handle) go(`/direct/${handle}`);
          }}
        />
        {actionRow?.isFollowing ? (
          <ListRow
            title="Unfollow"
            icon="person-remove-outline"
            destructive
            onPress={() => {
              if (actionRow) confirmUnfollow(actionRow);
              setActionRow(null);
            }}
          />
        ) : null}
        <ListRow
          title="Mute"
          icon="notifications-off-outline"
          onPress={() => {
            if (actionRow) muteUser(actionRow.username);
            setActionRow(null);
            show('Muted');
          }}
        />
        <ListRow
          title="Block"
          icon="ban-outline"
          destructive
          onPress={() => {
            if (actionRow) confirmBlock(actionRow);
          }}
        />
        <ListRow title="Cancel" onPress={() => setActionRow(null)} />
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerButton: { width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 10,
    paddingHorizontal: 12,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  search: { flex: 1, fontSize: 15, paddingVertical: 8 },
  list: { paddingBottom: 30 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  personText: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 },
  handle: { fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  name: { fontSize: 14, marginTop: 1 },
  meta: { fontSize: 12, lineHeight: 16, marginTop: 1 },
  you: { fontSize: 13, fontWeight: '600', paddingHorizontal: 4 },
  gate: { flex: 1, alignItems: 'center', paddingTop: 64, paddingHorizontal: 32, gap: 12 },
  gateTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  gateText: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginBottom: 6 },
  empty: { alignItems: 'center', paddingTop: 48, paddingHorizontal: 30, gap: 10 },
  emptyIcon: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 14, lineHeight: 19, textAlign: 'center', marginBottom: 6 },
});
