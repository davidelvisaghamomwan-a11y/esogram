/**
 * Add to Close Friends.
 *
 * Route: /settings/close-friends/add
 * Deep link: esogram://settings/close-friends/add
 *
 * Only accounts you follow are listed. Tap Add and the row stays in place, with
 * its button changed to Remove, so a mistake is one tap away.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  LayoutAnimation,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useCloseFriendsStore } from '@/store/closeFriendsStore';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { ScreenHeader, Notice, useNotice } from '@/components/profile/ui';
import { CloseFriendAvatar, CloseFriendButton } from './ui';
import { go, goBack } from '@/utils/navigation';

export function AddCloseFriendsScreen() {
  const theme = useTheme();
  const { gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  const members = useSettingsStore((state) => state.closeFriends);
  const hydrate = useCloseFriendsStore((state) => state.hydrate);
  const addCloseFriend = useCloseFriendsStore((state) => state.addCloseFriend);
  const removeCloseFriend = useCloseFriendsStore((state) => state.removeCloseFriend);
  const [query, setQuery] = useState('');
  const { notice, show } = useNotice();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (following[me] ?? [])
      .filter((username) => users[username] && username !== me)
      .filter(
        (username) =>
          !needle ||
          username.toLowerCase().includes(needle) ||
          users[username].displayName.toLowerCase().includes(needle)
      );
  }, [following, me, query, users]);

  const add = async (username: string) => {
    const result = await addCloseFriend(username);
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    if (result === 'added') show('Added to Close Friends');
    if (result === 'already') show('Already on your list');
    if (result === 'not_following') show('You can only add people you follow');
    if (result === 'blocked') show('This account is blocked');
    if (result === 'failed') show('Could not update Close Friends. Try again.');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title="Add to Close Friends"
        subtitle="People you follow"
        onBack={() => goBack('/settings/close-friends')}
        right={
          <Pressable
            onPress={() => go('/settings/close-friends')}
            style={styles.done}
            accessibilityRole="button"
            accessibilityLabel="Done adding close friends">
            <Text style={[styles.doneText, { color: theme.accent }]}>Done</Text>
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
          value={query}
          onChangeText={setQuery}
          placeholder="Search your following"
          placeholderTextColor={theme.textMuted}
          style={[styles.search, { color: theme.text }]}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          accessibilityLabel="Search people you follow"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={17} color={theme.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 34 }}>
        <Text style={[styles.hint, { color: theme.textMuted }]}>
          Add people you trust. They are not notified, and they still follow you normally.
        </Text>

        {rows.map((username) => {
          const user = users[username];
          const member = members.includes(username);
          return (
            <View key={username} style={[styles.row, { borderBottomColor: theme.border }]}>
              <Pressable
                onPress={() => go(`/profile/${username}`)}
                style={styles.person}
                accessibilityRole="button"
                accessibilityLabel={`Open ${username}`}>
                <CloseFriendAvatar avatar={user.avatar} ring={member} />
                <View style={styles.personText}>
                  <View style={styles.nameRow}>
                    <Text style={[styles.handle, { color: theme.text }]} numberOfLines={1}>
                      {username}
                    </Text>
                    <VerifiedBadge
                      username={username}
                      isVerified={Boolean(user.isVerified)}
                      showUsername={false}
                      size={13}
                    />
                  </View>
                  <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
                    {user.displayName}
                  </Text>
                  <Text
                    style={[
                      styles.meta,
                      { color: member ? theme.closeFriend : theme.textMuted },
                    ]}
                    numberOfLines={1}>
                    {member ? 'Close Friend' : 'Following'}
                  </Text>
                </View>
              </Pressable>
              <CloseFriendButton
                mode={member ? 'remove' : 'add'}
                username={username}
                onPress={async () => {
                  if (member) {
                    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                    const removed = await removeCloseFriend(username);
                    show(removed ? 'Removed from Close Friends' : 'Could not update Close Friends. Try again.');
                  } else {
                    add(username);
                  }
                }}
              />
            </View>
          );
        })}

        {!rows.length ? (
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { borderColor: theme.border }]}>
              <Ionicons name="people-outline" size={34} color={theme.textMuted} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              {query.trim() ? 'No match' : 'You are not following anyone yet'}
            </Text>
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              {query.trim()
                ? 'Try another name or username.'
                : 'Follow people first. Only accounts you follow can join your Close Friends list.'}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  done: { minHeight: 44, minWidth: 52, alignItems: 'flex-end', justifyContent: 'center' },
  doneText: { fontSize: 15, fontWeight: '700' },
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
  hint: { fontSize: 12, lineHeight: 17, paddingVertical: 12, paddingHorizontal: 2 },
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
  empty: { alignItems: 'center', paddingTop: 46, paddingHorizontal: 24, gap: 9 },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyText: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
