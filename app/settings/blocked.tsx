/**
 * Blocked accounts — /settings/blocked
 *
 * Deep links:
 *   instaclone://settings/blocked
 *   https://instaclone.app/settings/blocked
 *
 * Sub-links:
 *   row tap        -> /profile/:username/blocked     (limited preview)
 *   Unblock        -> DELETE /block/:username        (row slides out, count -1)
 *   long press     -> Unblock / View Profile / Report
 *   Find People    -> /explore/people
 *
 * The list is private. It lives in Settings, not on the profile, so only the
 * account owner sees it. A blocked account sees "User not found" instead.
 */
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  LayoutAnimation,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { type BlockedUser } from '@/data/mockBlockedMuted';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useProfileStore } from '@/store/profileStore';
import {
  BlockMuteInfoCard,
  BlockMuteSearch,
  BlockedAccountRow,
  EmptyBlockMute,
} from '@/components/settings/BlockMuteRows';
import { ListRow, Notice, ScreenHeader, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export default function BlockedUsersScreen() {
  const theme = useTheme();
  const entries = useBlockMuteStore((state) => state.blocked);
  const unblockUser = useBlockMuteStore((state) => state.unblockUser);
  const refresh = useBlockMuteStore((state) => state.refresh);
  const refreshing = useBlockMuteStore((state) => state.refreshing);
  const users = useProfileStore((state) => state.users);
  const { notice, show } = useNotice();
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [sheetFor, setSheetFor] = useState<BlockedUser | null>(null);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return entries;
    return entries.filter(
      (entry) =>
        entry.username.toLowerCase().includes(needle) ||
        entry.name.toLowerCase().includes(needle) ||
        (users[entry.username]?.displayName ?? '').toLowerCase().includes(needle)
    );
  }, [entries, query, users]);

  const askUnblock = useCallback(
    async (username: string) => {
      setSheetFor(null);
      const ok = await confirm({
        title: `Unblock @${username}?`,
        message:
          'They will be able to see your profile and follow you again. Their old likes and comments are not restored.',
        confirmLabel: 'Unblock',
      });
      if (!ok) return;
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      unblockUser(username);
      show(`Unblocked @${username}`);
    },
    [show, unblockUser]
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title="Blocked"
        right={
          <View style={styles.headerRight}>
            <Text style={[styles.count, { color: theme.textMuted }]}>{entries.length}</Text>
            <Pressable
              onPress={() => setSearchOpen((value) => !value)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={searchOpen ? 'Close search' : 'Search blocked accounts'}>
              <Ionicons name={searchOpen ? 'close' : 'search'} size={22} color={theme.text} />
            </Pressable>
          </View>
        }
      />

      {searchOpen ? (
        <BlockMuteSearch
          value={query}
          onChangeText={setQuery}
          placeholder="Search blocked accounts"
        />
      ) : null}

      <FlatList
        data={rows}
        keyExtractor={(item) => item.username}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.textMuted}
          />
        }
        ListHeaderComponent={
          <BlockMuteInfoCard
            icon="lock-closed-outline"
            text="Blocked accounts can't see your profile, posts, or stories. They won't be notified that you blocked them."
          />
        }
        ListEmptyComponent={
          entries.length === 0 ? (
            <EmptyBlockMute
              icon="ban-outline"
              title="You haven't blocked anyone"
              text="When you block someone, they'll appear here."
              actionLabel="Find People"
              onAction={() => go('/explore/people')}
            />
          ) : (
            <View style={styles.noResults}>
              <Text style={[styles.noResultsText, { color: theme.textMuted }]}>
                No blocked account matches “{query}”.
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <BlockedAccountRow
            entry={item}
            name={users[item.username]?.displayName ?? item.name}
            avatar={users[item.username]?.avatar ?? item.avatarUrl}
            onPress={() => go(`/profile/${item.username}/blocked`)}
            onUnblock={() => void askUnblock(item.username)}
            onLongPress={() => setSheetFor(item)}
          />
        )}
        ListFooterComponent={
          entries.length ? (
            <Text style={[styles.footer, { color: theme.textMuted }]}>
              Unblocking does not follow the account again. Old likes, comments and the DM thread
              stay gone.
            </Text>
          ) : null
        }
      />

      <Notice message={notice} />

      <Sheet
        visible={sheetFor !== null}
        onClose={() => setSheetFor(null)}
        title={sheetFor ? `@${sheetFor.username}` : undefined}>
        <ListRow
          title="Unblock"
          icon="checkmark-circle-outline"
          onPress={() => {
            const username = sheetFor?.username;
            if (username) void askUnblock(username);
          }}
        />
        <ListRow
          title="View Profile"
          subtitle="Shows User not found, as they see it"
          icon="person-outline"
          onPress={() => {
            const username = sheetFor?.username;
            setSheetFor(null);
            if (username) go(`/profile/${username}`);
          }}
        />
        <ListRow
          title="Report"
          icon="flag-outline"
          destructive
          onPress={() => {
            const username = sheetFor?.username;
            setSheetFor(null);
            if (username) go(`/report/user/${username}`);
          }}
        />
        <ListRow title="Cancel" onPress={() => setSheetFor(null)} />
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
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
