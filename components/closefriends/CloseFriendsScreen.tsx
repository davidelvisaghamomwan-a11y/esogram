/**
 * Close Friends main list.
 *
 * Routes:
 *   /settings/close-friends                     esogram://settings/close-friends
 *   /profile/:username/close-friends            owner only
 *   https://esogram.app/settings/close-friends
 *
 * The list is private. A profile route opened by anyone else shows the lock and
 * never reads a member row.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  LayoutAnimation,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  buildCloseFriendSuggestions,
  closeFriendTimeAgo,
  type CloseFriend,
} from '@/data/mockCloseFriends';
import { FOLLOW_META } from '@/data/mockFollowers';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  useCloseFriendRows,
  useCloseFriendsStore,
} from '@/store/closeFriendsStore';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { PrimaryButton, ScreenHeader, Notice, useNotice } from '@/components/profile/ui';
import {
  CloseFriendAvatar,
  CloseFriendButton,
  CloseFriendStar,
  CloseFriendsInfoCard,
  CloseFriendsTabs,
} from './ui';
import { go, goBack } from '@/utils/navigation';

export function CloseFriendsScreen({ profileUsername }: { profileUsername?: string }) {
  const theme = useTheme();
  const { gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  const closeFriendHandles = useSettingsStore((state) => state.closeFriends);
  const hydrate = useCloseFriendsStore((state) => state.hydrate);
  const addCloseFriend = useCloseFriendsStore((state) => state.addCloseFriend);
  const removeCloseFriend = useCloseFriendsStore((state) => state.removeCloseFriend);
  const members = useCloseFriendRows();

  const searchRef = useRef<TextInput>(null);
  const [tab, setTab] = useState<'members' | 'suggestions'>('members');
  const [query, setQuery] = useState('');
  const { notice, show } = useNotice();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const isOtherProfile = Boolean(profileUsername && profileUsername !== me);

  const suggestions = useMemo(
    () =>
      buildCloseFriendSuggestions({
        users,
        following,
        me,
        members: closeFriendHandles,
        weights: FOLLOW_META,
      }),
    [closeFriendHandles, following, me, users]
  );

  const needle = query.trim().toLowerCase();
  const matches = (row: { username: string; name: string }) =>
    !needle ||
    row.username.toLowerCase().includes(needle) ||
    row.name.toLowerCase().includes(needle);

  const visibleMembers = members.filter(matches);
  const visibleSuggestions = suggestions.filter(matches);

  const confirmRemove = (row: CloseFriend) => {
    Alert.alert(`Remove @${row.username} from Close Friends?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          const removed = await removeCloseFriend(row.username);
          show(removed ? 'Removed from Close Friends' : 'Could not update Close Friends. Try again.');
        },
      },
    ]);
  };

  const add = async (username: string) => {
    const result = await addCloseFriend(username);
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    if (result === 'added') show('Added to Close Friends');
    if (result === 'already') show('Already on your list');
    if (result === 'not_following') show('You can only add people you follow');
    if (result === 'blocked') show('This account is blocked');
    if (result === 'failed') show('Could not update Close Friends. Try again.');
  };

  if (isOtherProfile) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader
          title="Close Friends"
          subtitle={`@${profileUsername}`}
          onBack={() => goBack(`/profile/${profileUsername}`)}
        />
        <View style={styles.privateGate}>
          <View style={[styles.lockCircle, { borderColor: theme.border }]}>
            <Ionicons name="lock-closed-outline" size={34} color={theme.textMuted} />
          </View>
          <Text style={[styles.privateTitle, { color: theme.text }]}>This list is private</Text>
          <Text style={[styles.privateText, { color: theme.textMuted }]}>
            Only @{profileUsername} can see who is on this Close Friends list.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title="Close Friends"
        subtitle={`${members.length} ${members.length === 1 ? 'person' : 'people'}`}
        onBack={() => goBack(profileUsername ? `/profile/${profileUsername}` : '/settings')}
        right={
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => searchRef.current?.focus()}
              style={styles.headerButton}
              accessibilityRole="button"
              accessibilityLabel="Search close friends">
              <Ionicons name="search" size={21} color={theme.text} />
            </Pressable>
            <Pressable
              onPress={() => go('/settings/close-friends/add')}
              style={styles.headerButton}
              accessibilityRole="button"
              accessibilityLabel="Add people to Close Friends">
              <Ionicons name="person-add-outline" size={21} color={theme.text} />
            </Pressable>
          </View>
        }
      />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 34 }}>
        <CloseFriendsInfoCard />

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
            placeholder="Search your following"
            placeholderTextColor={theme.textMuted}
            style={[styles.search, { color: theme.text }]}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search close friends"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={17} color={theme.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <CloseFriendsTabs tab={tab} members={members.length} onSelect={setTab} />

        <View style={{ paddingHorizontal: gutter }}>
          {tab === 'members' ? (
            <>
              <View style={styles.sectionHead}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  Your close friends
                </Text>
                <Text style={[styles.sectionCount, { color: theme.textMuted }]}>
                  {members.length}
                </Text>
              </View>
              {visibleMembers.map((row) => (
                <View key={row.username} style={[styles.row, { borderBottomColor: theme.border }]}>
                  <Pressable
                    onPress={() => go(`/profile/${row.username}`)}
                    style={styles.person}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${row.username}`}>
                    <CloseFriendAvatar avatar={row.avatarUrl} />
                    <View style={styles.personText}>
                      <View style={styles.nameRow}>
                        <Text style={[styles.handle, { color: theme.text }]} numberOfLines={1}>
                          {row.username}
                        </Text>
                        <VerifiedBadge
                          username={row.username}
                          isVerified={row.isVerified}
                          showUsername={false}
                          size={13}
                        />
                        <CloseFriendStar size={13} />
                      </View>
                      <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
                        {row.name}
                      </Text>
                      <Text style={[styles.meta, { color: theme.closeFriend }]} numberOfLines={1}>
                        Added {closeFriendTimeAgo(row.addedAt)} ago
                      </Text>
                    </View>
                  </Pressable>
                  <CloseFriendButton
                    mode="remove"
                    username={row.username}
                    onPress={() => confirmRemove(row)}
                  />
                </View>
              ))}
              {!visibleMembers.length ? (
                <View style={styles.empty}>
                  <View style={[styles.emptyIcon, { borderColor: theme.border }]}>
                    <Ionicons name="star-outline" size={34} color={theme.closeFriend} />
                  </View>
                  <Text style={[styles.emptyTitle, { color: theme.text }]}>
                    {needle ? 'No match' : 'No Close Friends yet'}
                  </Text>
                  <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                    {needle
                      ? 'Try another name or username.'
                      : 'Add people you trust. Only they see your Close Friends stories, posts and notes.'}
                  </Text>
                  {!needle ? (
                    <PrimaryButton
                      label="Add People"
                      onPress={() => go('/settings/close-friends/add')}
                    />
                  ) : null}
                </View>
              ) : null}
            </>
          ) : (
            <>
              <View style={styles.sectionHead}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  People you follow
                </Text>
                <Text style={[styles.sectionCount, { color: theme.textMuted }]}>
                  {suggestions.length}
                </Text>
              </View>
              {visibleSuggestions.map((row) => (
                <View key={row.username} style={[styles.row, { borderBottomColor: theme.border }]}>
                  <Pressable
                    onPress={() => go(`/profile/${row.username}`)}
                    style={styles.person}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${row.username}`}>
                    <CloseFriendAvatar avatar={row.avatarUrl} ring={false} />
                    <View style={styles.personText}>
                      <View style={styles.nameRow}>
                        <Text style={[styles.handle, { color: theme.text }]} numberOfLines={1}>
                          {row.username}
                        </Text>
                        <VerifiedBadge
                          username={row.username}
                          isVerified={row.isVerified}
                          showUsername={false}
                          size={13}
                        />
                      </View>
                      <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
                        {row.name}
                      </Text>
                      <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
                        {row.reason}
                      </Text>
                    </View>
                  </Pressable>
                  <CloseFriendButton
                    mode="add"
                    username={row.username}
                    onPress={() => add(row.username)}
                  />
                </View>
              ))}
              {!visibleSuggestions.length ? (
                <View style={styles.empty}>
                  <View style={[styles.emptyIcon, { borderColor: theme.border }]}>
                    <Ionicons name="people-outline" size={34} color={theme.textMuted} />
                  </View>
                  <Text style={[styles.emptyTitle, { color: theme.text }]}>
                    {needle ? 'No match' : 'No suggestions'}
                  </Text>
                  <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                    {needle
                      ? 'Try another name or username.'
                      : 'Everyone you follow is already on your Close Friends list.'}
                  </Text>
                </View>
              ) : null}
            </>
          )}

          <Pressable
            onPress={() => go('/settings/close-friends/add')}
            style={[styles.addLink, { borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel="Add people to Close Friends">
            <Ionicons name="add-circle-outline" size={20} color={theme.accent} />
            <Text style={[styles.addLinkText, { color: theme.accent }]}>Add people</Text>
            <Ionicons name="chevron-forward" size={17} color={theme.textMuted} />
          </Pressable>

          <Text style={[styles.footnote, { color: theme.textMuted }]}>
            Nobody is told when you add or remove them. They see a green ring only when your
            next Close Friends story is live.
          </Text>
        </View>
      </ScrollView>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  headerButton: { width: 36, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 12,
    paddingHorizontal: 12,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  search: { flex: 1, fontSize: 15, paddingVertical: 8 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 14,
    paddingBottom: 4,
  },
  sectionTitle: { fontSize: 14, fontWeight: '700' },
  sectionCount: { fontSize: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  personText: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 },
  handle: { fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  name: { fontSize: 14, marginTop: 1 },
  meta: { fontSize: 12, marginTop: 1 },
  empty: { alignItems: 'center', paddingTop: 34, paddingHorizontal: 24, gap: 9 },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyText: { fontSize: 13, lineHeight: 18, textAlign: 'center', marginBottom: 4 },
  addLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    minHeight: 48,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 2,
  },
  addLinkText: { flex: 1, fontSize: 14, fontWeight: '700' },
  footnote: { fontSize: 12, lineHeight: 17, paddingTop: 14, paddingHorizontal: 4 },
  privateGate: { flex: 1, alignItems: 'center', paddingTop: 70, paddingHorizontal: 34, gap: 12 },
  lockCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privateTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  privateText: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
});
