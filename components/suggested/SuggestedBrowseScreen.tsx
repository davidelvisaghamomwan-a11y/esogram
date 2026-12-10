/**
 * Shared vertical Discover People screen.
 *
 *   app/explore/people.tsx                 mode="explore"
 *   app/explore/people/all.tsx             mode="all"
 *   app/feed/suggested.tsx                 mode="feed"
 *   app/profile/[username]/suggested.tsx   mode="profile"
 *
 * Deep links that land here:
 *   instaclone://explore/people
 *   instaclone://explore/people/all
 *   instaclone://feed/suggested
 *   instaclone://profile/alex_travels/suggested
 *   https://instaclone.app/explore/people
 *
 * Search, recent searches, chips, pull-to-refresh, infinite scroll, long-press
 * actions and the 3 s Undo bar are all here, so every route behaves the same.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  LayoutAnimation,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  SUGGESTED_PAGE_SIZE,
  SUGGESTED_TABS,
  categoryForProfile,
  matchesSuggestedTab,
  type SuggestedTab,
  type SuggestedUser,
} from '@/data/mockSuggested';
import { useLayout } from '@/lib/layout';
import { useSuggestedPalette } from '@/lib/suggestedTheme';
import {
  loadSuggestedSearches,
  saveSuggestedSearch,
} from '@/lib/suggestedApi';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useProfileStore } from '@/store/profileStore';
import { useSuggestedStore } from '@/store/suggestedStore';
import { confirm } from '@/utils/confirm';
import { ExploreHeader } from '@/components/explore/ui';
import { ListRow, Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';
import { SuggestedRow } from './SuggestedRow';
import { SuggestedUndoSnackbar } from './SuggestedUndoSnackbar';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export type SuggestedBrowseMode = 'explore' | 'all' | 'feed' | 'profile';

export function SuggestedBrowseScreen({ mode }: { mode: SuggestedBrowseMode }) {
  const palette = useSuggestedPalette();
  const { gutter } = useLayout();
  const params = useLocalSearchParams<{ username?: string }>();
  const suggested = useSuggestedStore((state) => state.suggested);
  const preferences = useSuggestedStore((state) => state.preferences);
  const refreshSuggested = useSuggestedStore((state) => state.refreshSuggested);
  const refreshing = useSuggestedStore((state) => state.refreshing);
  const blocked = useProfileStore((state) => state.blocked);
  const { notice, show } = useNotice();

  const routeUsername =
    typeof params.username === 'string' && params.username ? params.username : undefined;
  const category = mode === 'profile' ? categoryForProfile(routeUsername) : undefined;

  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<SuggestedTab>('all');
  const [visibleCount, setVisibleCount] = useState(SUGGESTED_PAGE_SIZE);
  const [recent, setRecent] = useState<string[]>([]);
  const [actionRow, setActionRow] = useState<SuggestedUser | null>(null);
  const searchRef = useRef<TextInput>(null);

  useEffect(() => {
    loadSuggestedSearches().then(setRecent).catch(() => {});
  }, []);

  useEffect(() => {
    setVisibleCount(SUGGESTED_PAGE_SIZE);
  }, [query, tab, mode, routeUsername]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return suggested
      .filter((user) => !blocked.includes(user.username))
      .filter((user) => {
        if (!preferences.useContacts && user.reason === 'contacts') return false;
        if (!preferences.useLocation && user.nearby) return false;
        if (category && user.category !== category) return false;
        if (needle) {
          return (
            user.username.toLowerCase().includes(needle) ||
            user.name.toLowerCase().includes(needle)
          );
        }
        return matchesSuggestedTab(user, tab);
      });
  }, [blocked, category, preferences.useContacts, preferences.useLocation, query, suggested, tab]);

  const visibleRows = rows.slice(0, visibleCount);
  const hasMore = visibleCount < rows.length;

  const submitSearch = () => {
    const value = query.trim();
    if (!value) return;
    saveSuggestedSearch(value).then(setRecent).catch(() => {});
    searchRef.current?.blur();
  };

  const chooseRecent = (value: string) => {
    setQuery(value);
    setTab('all');
    searchRef.current?.blur();
  };

  const refresh = () => {
    void refreshSuggested();
  };

  const dismiss = (user: SuggestedUser) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    useSuggestedStore.getState().dismissUser(user.username);
  };

  const confirmBlock = async (user: SuggestedUser) => {
    const ok = await confirm({
      title: `Block @${user.username}?`,
      message:
        'They cannot find your profile, posts or stories. They will never be suggested again.',
      confirmLabel: 'Block',
      destructive: true,
    });
    if (!ok) return;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    useBlockMuteStore.getState().blockUser(user.username, {
      reason: 'Other',
      alsoUnfollow: true,
    });
    setActionRow(null);
    show(`Blocked @${user.username}`);
  };

  const title =
    mode === 'profile'
      ? 'Suggested'
      : mode === 'feed'
        ? 'Suggested for you'
        : 'Discover People';
  const subtitle =
    mode === 'profile'
      ? routeUsername
        ? `Similar to @${routeUsername}`
        : 'People you may know'
      : mode === 'all'
        ? 'All suggestions'
        : 'People you may know';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <ExploreHeader
        title={title}
        subtitle={subtitle}
        right={
          <Pressable
            onPress={() => go('/explore/search')}
            accessibilityRole="button"
            accessibilityLabel="Search Explore"
            style={styles.headerButton}
            hitSlop={6}>
            <Ionicons name="search" size={23} color={palette.text} />
          </Pressable>
        }
      />

      <View
        style={[
          styles.search,
          { backgroundColor: palette.search, borderColor: palette.border, marginHorizontal: gutter },
        ]}>
        <Ionicons name="search" size={17} color={palette.secondary} />
        <TextInput
          ref={searchRef}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={submitSearch}
          placeholder="Search people"
          placeholderTextColor={palette.secondary}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search people"
          style={[styles.searchInput, { color: palette.text }]}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={palette.secondary} />
          </Pressable>
        ) : null}
      </View>

      {!query && recent.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.recentScroll}
          contentContainerStyle={[styles.recentRow, { paddingHorizontal: gutter }]}>
          <Text style={[styles.recentLabel, { color: palette.secondary }]}>Recent</Text>
          {recent.map((item) => (
            <Pressable
              key={item}
              onPress={() => chooseRecent(item)}
              accessibilityRole="button"
              accessibilityLabel={`Search ${item}`}
              style={[styles.recentChip, { borderColor: palette.border }]}>
              <Ionicons name="time-outline" size={13} color={palette.secondary} />
              <Text style={[styles.recentText, { color: palette.text }]}>{item}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {mode === 'explore' || mode === 'all' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipScroll}
          contentContainerStyle={[styles.chipRow, { paddingHorizontal: gutter }]}>
          {SUGGESTED_TABS.map((item) => {
            const selected = item.id === tab;
            return (
              <Pressable
                key={item.id}
                onPress={() => setTab(item.id)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${item.label} suggestions`}
                style={[
                  styles.chip,
                  {
                    backgroundColor: selected ? palette.chipActive : palette.chip,
                  },
                ]}>
                <Text
                  style={[styles.chipText, { color: selected ? palette.chipActiveText : palette.chipText }]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      <FlatList
        data={visibleRows}
        keyExtractor={(item) => item.username}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={palette.secondary}
          />
        }
        renderItem={({ item }) => (
          <SuggestedRow
            user={item}
            onOpen={() => go(`/profile/${encodeURIComponent(item.username)}`)}
            onLongPress={() => setActionRow(item)}
            onDismiss={() => dismiss(item)}
          />
        )}
        onEndReached={() => {
          if (hasMore) setVisibleCount((count) => count + SUGGESTED_PAGE_SIZE);
        }}
        onEndReachedThreshold={0.6}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="people-outline" size={48} color={palette.secondary} />
            <Text style={[styles.emptyTitle, { color: palette.text }]}>
              {query ? 'No people found' : 'No more suggestions'}
            </Text>
            <Text style={[styles.emptyText, { color: palette.secondary }]}>
              {query
                ? 'Try a different name or handle.'
                : 'You have seen everyone nearby for now.'}
            </Text>
            <PrimaryButton
              label={query ? 'Clear search' : 'Refresh'}
              onPress={() => {
                if (query) setQuery('');
                else refresh();
              }}
            />
          </View>
        }
        ListFooterComponent={<View style={{ height: 28 }} />}
      />

      <Sheet
        visible={Boolean(actionRow)}
        onClose={() => setActionRow(null)}
        title={actionRow ? `@${actionRow.username}` : undefined}>
        {actionRow ? (
          <>
            <ListRow
              title="View Profile"
              icon="person-outline"
              onPress={() => {
                const username = actionRow.username;
                setActionRow(null);
                go(`/profile/${encodeURIComponent(username)}`);
              }}
            />
            <ListRow
              title="Send Message"
              icon="paper-plane-outline"
              onPress={() => {
                const username = actionRow.username;
                setActionRow(null);
                go(`/direct/${encodeURIComponent(username)}`);
              }}
            />
            <ListRow
              title="Mute"
              subtitle="Hide their stories and posts without unfollowing"
              icon="notifications-off-outline"
              onPress={() => {
                const username = actionRow.username;
                useBlockMuteStore.getState().muteUser(username);
                setActionRow(null);
                show(`Muted @${username}`);
              }}
            />
            <ListRow
              title="Dismiss"
              subtitle="Do not suggest this account for 30 days"
              icon="close-circle-outline"
              onPress={() => {
                const user = actionRow;
                setActionRow(null);
                dismiss(user);
              }}
            />
            <ListRow
              title="Block"
              subtitle="Never suggest this account again"
              icon="ban-outline"
              destructive
              onPress={() => void confirmBlock(actionRow)}
            />
            <ListRow title="Cancel" onPress={() => setActionRow(null)} />
          </>
        ) : null}
      </Sheet>

      <SuggestedUndoSnackbar />
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    marginTop: 10,
    marginBottom: 6,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 8 },
  recentScroll: { flexGrow: 0, flexShrink: 0, height: 40 },
  recentRow: { alignItems: 'center', gap: 8, paddingVertical: 6 },
  recentLabel: { fontSize: 12, fontWeight: '700', marginRight: 2 },
  recentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    paddingHorizontal: 10,
    minHeight: 28,
  },
  recentText: { fontSize: 12, fontWeight: '500' },
  chipScroll: { flexGrow: 0, flexShrink: 0, height: 46 },
  chipRow: { gap: 8, paddingVertical: 6, paddingBottom: 8 },
  chip: { minHeight: 32, borderRadius: 16, paddingHorizontal: 14, justifyContent: 'center' },
  chipText: { fontSize: 13, fontWeight: '600' },
  listContent: { paddingTop: 2 },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 64, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700', marginTop: 4 },
  emptyText: { fontSize: 14, textAlign: 'center', marginBottom: 8 },
});
