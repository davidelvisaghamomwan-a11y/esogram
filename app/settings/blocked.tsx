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
 *   swipe Report   -> /report/user/:username
 *   long press     -> View Profile / Unblock / Report
 *   Find People    -> /explore/people
 *   Learn More     -> the public help page
 *
 * Why this screen lives in Settings: the list is private. It is not on the
 * profile, so only the account owner ever sees it.
 */
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  LayoutAnimation,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { useTheme } from '@/lib/theme';
import { blockedAgo, type BlockedUser } from '@/lib/mockBlocked';
import { useBlockedStore } from '@/store/blockedStore';
import { useProfileStore } from '@/store/profileStore';
import {
  SettingsScreen,
  SettingsSearchField,
} from '@/components/settings/ui';
import { ListRow, Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

// Android needs this once for LayoutAnimation (the slide-out on unblock).
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const HELP_URL = 'https://instaclone.app/help/blocked';

export default function BlockedUsersScreen() {
  const theme = useTheme();
  const entries = useBlockedStore((state) => state.entries);
  const unblockUser = useBlockedStore((state) => state.unblockUser);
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

  /** The unblock copy is fixed, so every entry point asks the same question. */
  const askUnblock = useCallback(
    async (username: string) => {
      setSheetFor(null);
      const ok = await confirm({
        title: `Unblock @${username}?`,
        message: "They'll be able to see your posts and follow you again.",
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
    <SettingsScreen
      title="Blocked Accounts"
      subtitle={`${entries.length}`}
      scroll={false}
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
      }>
      {searchOpen ? (
        <SettingsSearchField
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
        ListHeaderComponent={<InfoBanner />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={[styles.emptyCircle, { backgroundColor: theme.surface }]}>
              <Ionicons name="ban-outline" size={38} color={theme.textMuted} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No blocked accounts</Text>
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              When you block someone, they&apos;ll appear here.
            </Text>
            <View style={{ width: 220, marginTop: 10 }}>
              <PrimaryButton label="Find People" onPress={() => go('/explore/people')} />
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <BlockedRow
            entry={item}
            name={users[item.username]?.displayName ?? item.name}
            avatar={users[item.username]?.avatar ?? item.avatarUrl}
            onOpen={() => go(`/profile/${item.username}/blocked`)}
            onUnblock={() => void askUnblock(item.username)}
            onLongPress={() => setSheetFor(item)}
          />
        )}
        ListFooterComponent={
          rows.length ? (
            <Pressable
              onPress={() => Linking.openURL(HELP_URL).catch(() => {})}
              style={styles.learnMore}
              accessibilityRole="link"
              accessibilityLabel="Learn more about blocking">
              <Text style={[styles.learnMoreText, { color: theme.accent }]}>Learn More</Text>
            </Pressable>
          ) : null
        }
      />

      <Notice message={notice} />

      <Sheet
        visible={sheetFor !== null}
        onClose={() => setSheetFor(null)}
        title={sheetFor ? `@${sheetFor.username}` : undefined}>
        <ListRow
          title="View Profile"
          icon="person-outline"
          onPress={() => {
            const username = sheetFor?.username;
            setSheetFor(null);
            if (username) go(`/profile/${username}/blocked`);
          }}
        />
        <ListRow
          title="Unblock"
          icon="checkmark-circle-outline"
          onPress={() => {
            const username = sheetFor?.username;
            if (username) void askUnblock(username);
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
    </SettingsScreen>
  );
}

/** The lock banner under the header. One sentence per privacy fact. */
function InfoBanner() {
  const theme = useTheme();
  return (
    <View style={[styles.banner, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Ionicons name="lock-closed-outline" size={20} color={theme.textMuted} />
      <Text style={[styles.bannerText, { color: theme.textMuted }]}>
        Blocked accounts can&apos;t see your profile, posts, or stories. They won&apos;t be notified that you
        blocked them.
      </Text>
    </View>
  );
}

function BlockedRow({
  entry,
  name,
  avatar,
  onOpen,
  onUnblock,
  onLongPress,
}: {
  entry: BlockedUser;
  name: string;
  avatar: string;
  onOpen: () => void;
  onUnblock: () => void;
  onLongPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Swipeable
      overshootRight={false}
      renderRightActions={() => (
        <View style={styles.swipeActions}>
          <Pressable
            onPress={onUnblock}
            style={[styles.swipeButton, { backgroundColor: theme.accent }]}
            accessibilityRole="button"
            accessibilityLabel={`Unblock ${entry.username}`}>
            <Text style={styles.swipeText}>Unblock</Text>
          </Pressable>
          <Pressable
            onPress={() => go(`/report/user/${entry.username}`)}
            style={[styles.swipeButton, { backgroundColor: '#FF3040' }]}
            accessibilityRole="button"
            accessibilityLabel={`Report ${entry.username}`}>
            <Text style={styles.swipeText}>Report</Text>
          </Pressable>
        </View>
      )}>
      <Pressable
        onPress={onOpen}
        onLongPress={onLongPress}
        delayLongPress={350}
        style={[styles.row, { backgroundColor: theme.background, borderBottomColor: theme.border }]}
        accessibilityRole="button"
        accessibilityLabel={`${entry.username}, blocked ${blockedAgo(entry.blockedAt)}`}>
        <View style={styles.avatarWrap}>
          <Image source={{ uri: avatar }} style={styles.avatar} />
          {/* Grey veil: the photo is there, but the account is out of reach. */}
          <View style={styles.avatarOverlay} />
          <View style={styles.avatarBan}>
            <Ionicons name="ban" size={16} color="#FFFFFF" />
          </View>
        </View>
        <View style={styles.rowText}>
          <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
            {entry.username}
          </Text>
          <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
            {name}
          </Text>
          <Text style={[styles.time, { color: theme.textMuted }]}>
            Blocked {blockedAgo(entry.blockedAt)}
            {entry.reason !== 'Other' ? ` · ${entry.reason}` : ''}
          </Text>
        </View>
        <Pressable
          onPress={onUnblock}
          style={[styles.unblock, { backgroundColor: '#0095F6' }]}
          accessibilityRole="button"
          accessibilityLabel={`Unblock ${entry.username}`}>
          <Text style={styles.unblockText}>Unblock</Text>
        </Pressable>
      </Pressable>
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  count: { fontSize: 14, fontWeight: '600' },
  listContent: { paddingBottom: 40 },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    padding: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bannerText: { flex: 1, fontSize: 13, lineHeight: 18 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatarWrap: { width: 44, height: 44 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#EFEFEF' },
  avatarOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  avatarBan: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#737373',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  rowText: { flex: 1, gap: 1 },
  username: { fontSize: 14, fontWeight: '700' },
  name: { fontSize: 14 },
  time: { fontSize: 12, marginTop: 1 },
  unblock: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unblockText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  swipeActions: { flexDirection: 'row' },
  swipeButton: { width: 78, alignItems: 'center', justifyContent: 'center' },
  swipeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 48, gap: 8 },
  emptyCircle: { width: 92, height: 92, borderRadius: 46, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 17, fontWeight: '700', marginTop: 6 },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  learnMore: { alignItems: 'center', paddingVertical: 20 },
  learnMoreText: { fontSize: 14, fontWeight: '600' },
});
