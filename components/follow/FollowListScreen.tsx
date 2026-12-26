/**
 * Shared Followers / Following screen.
 *
 * One component drives every list route:
 *   /profile/:username/followers
 *   /profile/:username/following
 *   /profile/:username/followers/search
 *   /profile/:username/following/search
 *
 * Rows never own follow state: they read `profileStore.following`, so a change
 * on a profile, in a request or on this list shows everywhere at once.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  LayoutAnimation,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  FOLLOW_CATEGORIES,
  FOLLOWERS_PAGE_SIZE,
  compactFollowCount,
  followMetaFor,
  shortDescription,
  followTimeAgo,
  matchesFollowCategory,
  sortFollowRows,
  toFollowUser,
  type FollowCategory,
  type FollowMode,
  type FollowSort,
  type FollowUser,
} from '@/data/mockFollowers';
import {
  fetchFollowersRemote,
  fetchFollowingRemote,
  followRemote,
  unfollowRemote,
  type RemoteFollowUser,
} from '@/lib/followApi';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { followersOf, useProfileStore } from '@/store/profileStore';
import { usePrivateStore } from '@/store/privateStore';
import { useFollowStore } from '@/store/followStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { SuggestedSection } from '@/components/suggested/SuggestedSection';
import {
  Empty,
  ListRow,
  PrimaryButton,
  ScreenHeader,
  Sheet,
  useNotice,
  Notice,
} from '@/components/profile/ui';
import {
  CloseFriendStar,
  FollowCategoryChips,
  FollowSortChips,
  FollowStateButton,
  FollowTabs,
} from './ui';
import { useCloseFriendsStore } from '@/store/closeFriendsStore';
import { FollowManageSheet } from './FollowManageSheet';
import { go, goBack, goReplace } from '@/utils/navigation';

type Props = {
  mode: FollowMode;
  /** A dedicated full-screen live search route. */
  searchOnly?: boolean;
  autoFocus?: boolean;
};

function encode(value: string) {
  return encodeURIComponent(value);
}

export function FollowListScreen({ mode, searchOnly = false, autoFocus = false }: Props) {
  const theme = useTheme();
  const { gutter } = useLayout();
  const params = useLocalSearchParams<{
    username?: string;
    category?: string;
    q?: string;
  }>();

  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  const blocked = useProfileStore((state) => state.blocked);
  const requested = usePrivateStore((state) => state.requested);
  const cancelRequest = usePrivateStore((state) => state.cancelRequest);
  const closeFriends = useSettingsStore((state) => state.closeFriends);

  const followedAtMap = useFollowStore((state) => state.followedAt);
  const followedAtFor = useFollowStore((state) => state.followedAtFor);
  const followUser = useFollowStore((state) => state.followUser);
  const unfollowUser = useFollowStore((state) => state.unfollowUser);
  const removeFollower = useFollowStore((state) => state.removeFollower);
  const blockUser = useFollowStore((state) => state.blockUser);
  const muteUser = useFollowStore((state) => state.muteUser);

  const [query, setQuery] = useState(typeof params.q === 'string' ? params.q : '');
  const [category, setCategory] = useState<FollowCategory>(() => {
    const value = typeof params.category === 'string' ? params.category : 'all';
    return FOLLOW_CATEGORIES.some((item) => item.id === value)
      ? (value as FollowCategory)
      : 'all';
  });
  const [sort, setSort] = useState<FollowSort>('top');
  const [actionRow, setActionRow] = useState<FollowUser | null>(null);
  // The small menu behind the Follow button: Following or Requested.
  const [manageRow, setManageRow] = useState<FollowUser | null>(null);
  const mutedRows = useBlockMuteStore((state) => state.muted);
  const [refreshing, setRefreshing] = useState(false);
  const [visibleCount, setVisibleCount] = useState(FOLLOWERS_PAGE_SIZE);
  // The Worker holds the real follow graph. Device rows stay as the fallback.
  const [serverRows, setServerRows] = useState<FollowUser[]>([]);
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const [nextServerPage, setNextServerPage] = useState<number | null>(null);
  const [loadingServer, setLoadingServer] = useState(false);
  // A follow made here for an account the device does not know yet.
  const [followOverrides, setFollowOverrides] = useState<Record<string, boolean>>({});
  const searchRef = useRef<TextInput>(null);
  const { notice, show } = useNotice();

  const username =
    typeof params.username === 'string' && params.username ? params.username : me;
  const account = users[username];
  const isMe = username === me;
  const isFollowingAccount = (following[me] ?? []).includes(username);
  const canView = Boolean(account) && (isMe || !account?.isPrivate || isFollowingAccount);

  const baseRows = useMemo(() => {
    if (!account || !canView) return [] as FollowUser[];
    const handles =
      mode === 'followers'
        ? followersOf({ users, following }, username)
        : following[username] ?? [];
    return handles
      .filter((handle) => handle !== username && users[handle] && !blocked.includes(handle))
      .map((handle) => {
        const row = toFollowUser({
          user: users[handle],
          me,
          following,
          requested,
          closeFriends,
        });
        const newFollow = followedAtMap[handle] ?? followedAtFor(handle);
        return newFollow ? { ...row, followedAt: newFollow } : row;
      });
  }, [
    account,
    blocked,
    canView,
    closeFriends,
    followedAtFor,
    followedAtMap,
    following,
    me,
    mode,
    requested,
    users,
    username,
  ]);

  // Server rows first, then every device row the page does not include.
  const allRows = useMemo(() => {
    const merged = serverRows.length
      ? (() => {
          const seen = new Set(serverRows.map((row) => row.username));
          return [...serverRows, ...baseRows.filter((row) => !seen.has(row.username))];
        })()
      : baseRows;
    return merged.map((row) =>
      row.username in followOverrides ? { ...row, isFollowing: followOverrides[row.username] } : row
    );
  }, [baseRows, followOverrides, serverRows]);

  const loadServerPage = useCallback(
    async (page: number) => {
      setLoadingServer(true);
      const answer =
        mode === 'followers'
          ? await fetchFollowersRemote(username, page)
          : await fetchFollowingRemote(username, page);
      setLoadingServer(false);
      if (!answer) return;
      const profile = useProfileStore.getState();
      const mapped = (answer.users ?? []).map((row) =>
        rowFromServer(
          row,
          profile.me,
          profile.following,
          usePrivateStore.getState().requested,
          useSettingsStore.getState().closeFriends
        )
      );
      setServerRows((current) =>
        page === 1
          ? mapped
          : [
              ...current,
              ...mapped.filter((row) => !current.some((item) => item.username === row.username)),
            ]
      );
      if (typeof answer.total === 'number') setServerTotal(answer.total);
      setNextServerPage(answer.next_page ?? answer.nextPage ?? null);
    },
    [mode, username]
  );

  // A new profile or a switch between Followers and Following starts again.
  useEffect(() => {
    setServerRows([]);
    setServerTotal(null);
    setNextServerPage(null);
    setFollowOverrides({});
    void loadServerPage(1);
  }, [loadServerPage]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = allRows.filter((row) => {
      if (
        needle &&
        !row.username.toLowerCase().includes(needle) &&
        !row.name.toLowerCase().includes(needle)
      ) {
        return false;
      }
      if (mode === 'following' && isMe && category !== 'all') {
        return matchesFollowCategory(row, category);
      }
      return true;
    });
    // Order: the people this viewer already follows first, then the newest
    // follow. "Recent" drops the first group and keeps only the newest follow.
    const sorted = sortFollowRows(filtered, sort === 'top' ? 'recent' : sort);
    if (sort !== 'top') return sorted;
    const priority = (row: FollowUser) =>
      mode === 'following'
        ? row.isFollowing
          ? 0
          : 1
        : row.isFollower || row.isFollowing
          ? 0
          : 1;
    return sorted
      .map((row, index) => ({ row, index }))
      .sort((a, b) => priority(a.row) - priority(b.row) || a.index - b.index)
      .map((item) => item.row);
  }, [allRows, category, isMe, mode, query, sort]);

  // The server pages the list itself; the device fallback grows on scroll.
  const visibleRows = serverRows.length ? rows : rows.slice(0, visibleCount);

  useEffect(() => {
    setVisibleCount(FOLLOWERS_PAGE_SIZE);
  }, [query, category, sort, mode, username]);

  useEffect(() => {
    if (!autoFocus) return;
    const timer = setTimeout(() => searchRef.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, [autoFocus]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await new Promise((resolve) => setTimeout(resolve, 450));
    setRefreshing(false);
    show(`${mode === 'followers' ? 'Followers' : 'Following'} updated`);
  }, [mode, show]);

  const removeWithAnimation = (row: FollowUser) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    removeFollower(row.username);
    setServerRows((current) => current.filter((item) => item.username !== row.username));
    setServerTotal((current) => (current === null ? current : Math.max(0, current - 1)));
    show(`Removed @${row.username}`);
  };

  const confirmRemove = (row: FollowUser) => {
    Alert.alert(
      `Remove @${row.username} as a follower?`,
      'They will not be told. A private account needs their follow request again.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => removeWithAnimation(row) },
      ]
    );
  };

  const doUnfollow = (row: FollowUser) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    // A row from the Worker may be unknown to the device graph: ask the server.
    if ((following[me] ?? []).includes(row.username)) {
      unfollowUser(row.username);
    } else {
      void unfollowRemote(row.username);
    }
    setFollowOverrides((current) => ({ ...current, [row.username]: false }));
    show(`Unfollowed @${row.username}`);
  };

  const confirmUnfollow = (row: FollowUser) => {
    Alert.alert(`Unfollow @${row.username}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unfollow', style: 'destructive', onPress: () => doUnfollow(row) },
    ]);
  };

  const confirmBlock = (row: FollowUser) => {
    Alert.alert(
      `Block @${row.username}?`,
      'They cannot find your profile, posts or stories. Both follow edges are removed. They are not notified.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: () => {
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
            blockUser(row.username);
            setActionRow(null);
            show(`Blocked @${row.username}`);
          },
        },
      ]
    );
  };

  const onPrimaryAction = (row: FollowUser) => {
    if (row.username === me) return;
    if (isMe && mode === 'followers') {
      confirmRemove(row);
      return;
    }
    // Own Following list: one tap unfollows. The other person is not told.
    if (isMe && mode === 'following') {
      doUnfollow(row);
      return;
    }
    // "Requested" opens Cancel Request; "Following" opens the small menu.
    if (row.isRequested || row.isFollowing) {
      setManageRow(row);
      return;
    }
    // Server-only accounts follow through the Worker, then the row updates.
    if (!users[row.username]) {
      void followRemote(row.username).then((outcome) => {
        if (!outcome) {
          show('Could not follow. Check your connection.');
          return;
        }
        if (outcome.requested) {
          show(`Follow request sent to @${row.username}`);
          return;
        }
        setFollowOverrides((current) => ({ ...current, [row.username]: true }));
        show(`Following @${row.username}`);
      });
      return;
    }
    const result = followUser(row.username);
    if (result === 'requested') show(`Follow request sent to @${row.username}`);
    if (result === 'following') show(`Following @${row.username}`);
  };

  const toggleMute = (row: FollowUser) => {
    const mute = useBlockMuteStore.getState();
    if (mute.isMuted(row.username)) {
      mute.unmuteUser(row.username);
      show(`Unmuted @${row.username}`);
    } else {
      mute.muteUser(row.username);
      show(`Muted @${row.username}`);
    }
  };

  const toggleCloseFriend = async (row: FollowUser) => {
    const friends = useCloseFriendsStore.getState();
    if (useSettingsStore.getState().closeFriends.includes(row.username)) {
      const removed = await friends.removeCloseFriend(row.username);
      if (removed) show(`Removed @${row.username} from Close Friends`);
      return;
    }
    const result = await friends.addCloseFriend(row.username);
    if (result === 'added') show(`Added @${row.username} to Close Friends`);
    if (result === 'not_following') show('Follow this account first.');
  };

  const onSearch = () => {
    if (searchOnly) {
      searchRef.current?.focus();
      return;
    }
    go(`/profile/${encode(username)}/${mode}/search`);
  };

  const switchMode = (next: FollowMode) => {
    if (next === mode) return;
    goReplace(`/profile/${encode(username)}/${next}`);
  };

  const openCategories = () => {
    go(`/profile/${encode(username)}/following/categories`);
  };

  const label = mode === 'followers' ? 'followers' : 'following';
  const title = searchOnly
    ? `Search ${label}`
    : mode === 'followers'
      ? 'Followers'
      : 'Following';

  const renderPrivateGate = () => (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title={label === 'followers' ? 'Followers' : 'Following'}
        subtitle={`@${username}`}
        onBack={() => goBack(`/profile/${encode(username)}`)}
      />
      <View style={styles.gate}>
        <View style={[styles.gateCircle, { borderColor: theme.border }]}>
          <Ionicons name="lock-closed-outline" size={34} color={theme.textMuted} />
        </View>
        <Text style={[styles.gateTitle, { color: theme.text }]}>Follow to see {label}</Text>
        <Text style={[styles.gateText, { color: theme.textMuted }]}>
          @{username} has a private account. Follow them to see who they follow and who follows
          them.
        </Text>
        <FollowStateButton
          state={
            (following[me] ?? []).includes(username)
              ? 'following'
              : requested.includes(username)
                ? 'requested'
                : 'follow'
          }
          onPress={() => {
            if (requested.includes(username)) {
              Alert.alert('Cancel follow request?', 'They will not be told.', [
                { text: 'Keep', style: 'cancel' },
                {
                  text: 'Cancel request',
                  style: 'destructive',
                  onPress: () => {
                    void cancelRequest(username);
                    show('Follow request cancelled');
                  },
                },
              ]);
              return;
            }
            const result = followUser(username);
            if (result === 'requested') show('Follow request sent');
            if (result === 'following') show(`Following @${username}`);
          }}
        />
      </View>
      <Notice message={notice} />
    </SafeAreaView>
  );

  if (!account) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title={title} onBack={() => goBack('/profile')} />
        <Empty text="This account does not exist." />
      </SafeAreaView>
    );
  }

  if (!canView) return renderPrivateGate();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title={title}
        subtitle={
          searchOnly
            ? undefined
            : (() => {
                const total = serverTotal ?? allRows.length;
                // "1 follower", not "1 followers".
                return `${compactFollowCount(total)} ${label === 'followers' && total === 1 ? 'follower' : label}`;
              })()
        }
        onBack={() => goBack(`/profile/${encode(username)}`)}
        right={
          <Pressable
            onPress={onSearch}
            style={styles.headerButton}
            accessibilityRole="button"
            accessibilityLabel={`Search ${label}`}
            hitSlop={6}>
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
          placeholder={`Search ${label}`}
          placeholderTextColor={theme.textMuted}
          style={[styles.search, { color: theme.text }]}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus={autoFocus}
          returnKeyType="search"
          accessibilityLabel={`Search ${label}`}
        />
        {query ? (
          <Pressable
            onPress={() => setQuery('')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={17} color={theme.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {!searchOnly && isMe ? <FollowTabs mode={mode} onSelect={switchMode} /> : null}

      {!searchOnly && isMe && mode === 'following' ? (
        <>
          <FollowCategoryChips
            categories={FOLLOW_CATEGORIES}
            active={category}
            onSelect={(next) => {
              setCategory(next);
              router.setParams({ category: next });
            }}
          />
          <Pressable
            onPress={openCategories}
            accessibilityRole="button"
            accessibilityLabel="Learn about following categories"
            style={styles.categoryLink}>
            <Ionicons name="information-circle-outline" size={15} color={theme.textMuted} />
            <Text style={[styles.categoryLinkText, { color: theme.textMuted }]}>
              About these categories
            </Text>
          </Pressable>
        </>
      ) : null}

      {!searchOnly ? <FollowSortChips sort={sort} onSelect={setSort} /> : null}

      <FlatList
        data={visibleRows}
        keyExtractor={(item) => item.username}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.listContent, { paddingHorizontal: gutter }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={theme.textMuted}
          />
        }
        onEndReached={() => {
          if (nextServerPage !== null) {
            if (!loadingServer) void loadServerPage(nextServerPage);
            return;
          }
          if (visibleCount < rows.length) {
            setVisibleCount((count) => count + FOLLOWERS_PAGE_SIZE);
          }
        }}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          <FollowEmpty
            query={query}
            mode={mode}
            category={isMe && mode === 'following' ? category : 'all'}
            onFindPeople={() => go('/explore/people')}
            onShowAll={() => setCategory('all')}
          />
        }
        ListFooterComponent={
          isMe ? (
            <SuggestedSection variant="followers" username={me} />
          ) : (
            <View style={{ height: 24 }} />
          )
        }
        renderItem={({ item }) => (
          <FollowRow
            row={item}
            isMe={item.username === me}
            ownerMode={isMe ? mode : null}
            leastInteracted={isMe && mode === 'following' && category === 'least'}
            onOpen={() => go(`/profile/${encode(item.username)}`)}
            onLongPress={() => {
              if (item.username !== me) setActionRow(item);
            }}
            onAction={() => onPrimaryAction(item)}
            onRemove={() => confirmRemove(item)}
            onBlock={() => confirmBlock(item)}
            onUnfollow={() => confirmUnfollow(item)}
          />
        )}
      />

      <FollowManageSheet
        row={manageRow}
        visible={Boolean(manageRow)}
        muted={Boolean(manageRow && mutedRows.some((item) => item.username === manageRow.username))}
        closeFriend={Boolean(manageRow && closeFriends.includes(manageRow.username))}
        onClose={() => setManageRow(null)}
        onUnfollow={() => {
          if (manageRow) doUnfollow(manageRow);
          setManageRow(null);
        }}
        onToggleMute={() => {
          if (manageRow) toggleMute(manageRow);
          setManageRow(null);
        }}
        onToggleCloseFriend={() => {
          if (manageRow) void toggleCloseFriend(manageRow);
          setManageRow(null);
        }}
        onCancelRequest={() => {
          if (manageRow) {
            void cancelRequest(manageRow.username);
            show('Follow request cancelled');
          }
          setManageRow(null);
        }}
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
            if (handle) go(`/profile/${encode(handle)}`);
          }}
        />
        <ListRow
          title="Send message"
          icon="paper-plane-outline"
          onPress={() => {
            const handle = actionRow?.username;
            setActionRow(null);
            if (handle) go(`/direct/${encode(handle)}`);
          }}
        />
        {actionRow && (actionRow.isFollowing || (isMe && mode === 'following')) ? (
          <ListRow
            title="Unfollow"
            subtitle="Their posts leave your feed. They are not told."
            icon="person-remove-outline"
            destructive
            onPress={() => {
              if (actionRow) doUnfollow(actionRow);
              setActionRow(null);
            }}
          />
        ) : null}
        {actionRow && actionRow.username !== me ? (
          <ListRow
            title="Mute"
            subtitle="Hide their posts and stories without unfollowing"
            icon="notifications-off-outline"
            onPress={() => {
              if (actionRow) muteUser(actionRow.username);
              setActionRow(null);
              show('Muted');
            }}
          />
        ) : null}
        {actionRow && actionRow.isFollowing ? (
          <ListRow
            title="Hide story"
            subtitle="Their story will not appear in your tray"
            icon="eye-off-outline"
            onPress={() => {
              if (actionRow) useBlockMuteStore.getState().muteUser(actionRow.username, { muteStory: true });
              setActionRow(null);
              show('Story hidden');
            }}
          />
        ) : null}
        {isMe && mode === 'followers' && actionRow ? (
          <ListRow
            title="Remove follower"
            subtitle="They must ask again if your account is private"
            icon="person-remove-outline"
            destructive
            onPress={() => {
              if (actionRow) removeWithAnimation(actionRow);
              setActionRow(null);
            }}
          />
        ) : null}
        {actionRow ? (
          <ListRow
            title="Block"
            subtitle="Removes both follows and hides each profile"
            icon="ban-outline"
            destructive
            onPress={() => {
              if (actionRow) confirmBlock(actionRow);
            }}
          />
        ) : null}
        <ListRow title="Cancel" onPress={() => setActionRow(null)} />
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

/* -------------------------------------------------------------------------- */
/* Row                                                                        */
/* -------------------------------------------------------------------------- */

function FollowRow({
  row,
  isMe,
  ownerMode,
  leastInteracted,
  onOpen,
  onLongPress,
  onAction,
  onRemove,
  onBlock,
  onUnfollow,
}: {
  row: FollowUser;
  isMe: boolean;
  ownerMode: FollowMode | null;
  leastInteracted: boolean;
  onOpen: () => void;
  onLongPress: () => void;
  onAction: () => void;
  onRemove: () => void;
  onBlock: () => void;
  onUnfollow: () => void;
}) {
  const theme = useTheme();
  const preferences = useFollowStore((state) => state.preferences);
  const followedAgo = followTimeAgo(row.followedAt);
  const subtitle = isMe
    ? 'You'
    : leastInteracted
      ? `Least interacted · ${followTimeAgo(row.lastInteractionAt)} ago`
      : row.isFollower && preferences.showFollowsYou
        ? 'Follows you'
        : row.mutualFollowers ||
          (row.isFollowing
            ? followedAgo === 'now'
              ? 'Followed just now'
              : `Followed ${followedAgo} ago`
            : '');

  const right = isMe ? (
    <Text style={[styles.you, { color: theme.textMuted }]}>You</Text>
  ) : ownerMode === 'followers' ? (
    <Pressable
      onPress={onRemove}
      accessibilityRole="button"
      accessibilityLabel={`Remove ${row.username}`}
      style={({ pressed }) => [
        styles.secondaryButton,
        // White with a grey edge, as the reference shows.
        { backgroundColor: theme.background, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
      ]}>
      <Text style={[styles.secondaryText, { color: theme.text }]}>Remove</Text>
    </Pressable>
  ) : ownerMode === 'following' ? (
    <FollowStateButton
      state="following"
      onPress={onAction}
      label={leastInteracted ? 'Unfollow' : undefined}
      chevron={!leastInteracted}
      accessibilityLabel={
        leastInteracted ? `Unfollow ${row.username}` : `Following ${row.username}, manage`
      }
      compact
    />
  ) : (
    <FollowStateButton
      state={row.isRequested ? 'requested' : row.isFollowing ? 'following' : 'follow'}
      onPress={onAction}
      chevron={row.isFollowing && !row.isRequested}
      accessibilityLabel={
        row.isRequested
          ? `Requested ${row.username}, manage request`
          : row.isFollowing
            ? `Following ${row.username}, manage`
            : `Follow ${row.username}`
      }
      compact
    />
  );

  const content = (
    <View style={[styles.row, { borderBottomColor: theme.border }]}>
      <Pressable
        onPress={onOpen}
        onLongPress={onLongPress}
        delayLongPress={280}
        style={styles.person}
        accessibilityRole="button"
        accessibilityLabel={`Open ${row.username}`}>
        <Image
          source={{ uri: row.avatarUrl }}
          style={[styles.avatar, { backgroundColor: theme.skeleton }]}
        />
        <View style={styles.personText}>
          <View style={styles.handleRow}>
            <Text style={[styles.handle, { color: theme.text }]} numberOfLines={1}>
              {row.username}
            </Text>
            <VerifiedBadge
              username={row.username}
              isVerified={row.isVerified}
              showUsername={false}
              size={13}
            />
            {row.isCloseFriend ? <CloseFriendStar /> : null}
          </View>
          <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
            {row.description ? `${row.name} • ${row.description}` : row.name}
          </Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: theme.textMuted }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {right}
    </View>
  );

  if (!ownerMode || isMe) return content;

  return (
    <Swipeable
      overshootRight={false}
      friction={2}
      rightThreshold={36}
      renderRightActions={() => (
        <View style={styles.swipeActions}>
          {ownerMode === 'followers' ? (
            <Pressable
              onPress={onRemove}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${row.username}`}
              style={[styles.swipeAction, { backgroundColor: theme.danger }]}>
              <Text style={[styles.swipeText, { color: theme.onAccent }]}>Remove</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={onUnfollow}
              accessibilityRole="button"
              accessibilityLabel={`Unfollow ${row.username}`}
              style={[styles.swipeAction, { backgroundColor: theme.textMuted }]}>
              <Text style={[styles.swipeText, { color: theme.onAccent }]}>Unfollow</Text>
            </Pressable>
          )}
          <Pressable
            onPress={onBlock}
            accessibilityRole="button"
            accessibilityLabel={`Block ${row.username}`}
            style={[styles.swipeAction, { backgroundColor: theme.text }]}>
            <Text style={[styles.swipeText, { color: theme.background }]}>Block</Text>
          </Pressable>
        </View>
      )}>
      {content}
    </Swipeable>
  );
}

/* -------------------------------------------------------------------------- */
/* Empty, gate and suggestions                                                */
/* -------------------------------------------------------------------------- */

/** One Worker row in the shape the list draws. */
function rowFromServer(
  row: RemoteFollowUser,
  me: string,
  following: Record<string, string[]>,
  requested: string[],
  closeFriends: string[]
): FollowUser {
  const meta = followMetaFor(row.username);
  const iFollow = Boolean(row.is_following) || (following[me] ?? []).includes(row.username);
  const followsMe = Boolean(row.is_follower) || (following[row.username] ?? []).includes(me);
  return {
    id: row.id,
    username: row.username,
    name: row.name || row.username,
    avatarUrl: row.avatar_url ?? '',
    description: shortDescription(row.bio),
    isVerified: Boolean(row.is_verified),
    isFollowing: iFollow,
    isFollower: followsMe,
    isRequested: requested.includes(row.username),
    isCloseFriend: closeFriends.includes(row.username) || meta.closeFriend,
    followedAt: row.followed_at || meta.followedAt,
    mutualFollowers: followsMe ? 'Follows you' : meta.mutualFollowers,
    lastInteractionAt: meta.lastInteractionAt,
    feedWeight: meta.feedWeight,
  };
}

function FollowEmpty({
  query,
  mode,
  category,
  onFindPeople,
  onShowAll,
}: {
  query: string;
  mode: FollowMode;
  category: FollowCategory;
  onFindPeople: () => void;
  onShowAll: () => void;
}) {
  const theme = useTheme();
  const trimmed = query.trim();
  const filtered = !trimmed && category !== 'all';
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { borderColor: theme.border }]}>
        <Ionicons
          name={trimmed ? 'search' : mode === 'followers' ? 'people-outline' : 'person-add-outline'}
          size={35}
          color={theme.textMuted}
        />
      </View>
      <Text style={[styles.emptyTitle, { color: theme.text }]}>
        {trimmed
          ? `No results for '${trimmed}'`
          : filtered
            ? 'No accounts in this category'
            : mode === 'followers'
              ? 'No followers yet'
              : 'Not following anyone yet'}
      </Text>
      <Text style={[styles.emptyText, { color: theme.textMuted }]}>
        {trimmed
          ? 'Try another name or username.'
          : filtered
            ? 'Everyone you follow is outside this filter. Show all to see the full list.'
            : mode === 'followers'
              ? 'When people follow this account, they appear here.'
              : 'Accounts you follow will appear here.'}
      </Text>
      {!trimmed ? (
        <PrimaryButton
          label={filtered ? 'Show all' : 'Find People'}
          onPress={filtered ? onShowAll : onFindPeople}
        />
      ) : null}
    </View>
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
    marginBottom: 2,
    paddingHorizontal: 12,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  search: { flex: 1, fontSize: 15, paddingVertical: 8 },

  categoryLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingBottom: 6,
    alignSelf: 'flex-start',
  },
  categoryLinkText: { fontSize: 12, fontWeight: '500' },

  listContent: { paddingBottom: 28 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  personText: { flex: 1, minWidth: 0 },
  handleRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 },
  handle: { fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  name: { fontSize: 14, marginTop: 1 },
  subtitle: { fontSize: 12, lineHeight: 16, marginTop: 1 },
  you: { fontSize: 13, fontWeight: '600', paddingHorizontal: 4 },

  secondaryButton: {
    minWidth: 78,
    height: 32,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryText: { fontSize: 14, fontWeight: '700' },

  swipeActions: { flexDirection: 'row' },
  swipeAction: {
    width: 76,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  swipeText: { fontSize: 13, fontWeight: '700' },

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

  gate: { flex: 1, alignItems: 'center', paddingTop: 64, paddingHorizontal: 32, gap: 12 },
  gateCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gateTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  gateText: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginBottom: 6 },

  suggestBlock: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 18, paddingTop: 14 },
  suggestHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginBottom: 10,
  },
  suggestTitle: { fontSize: 15, fontWeight: '700' },
  suggestAll: { fontSize: 13, fontWeight: '700' },
  suggestRow: { gap: 13, paddingRight: 12 },
  suggestCard: {
    width: 122,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    alignItems: 'center',
    paddingVertical: 12,
    gap: 7,
  },
  suggestAvatar: { width: 62, height: 62, borderRadius: 31 },
  suggestHandle: { fontSize: 12, fontWeight: '700', maxWidth: 104 },
});
