/**
 * Close friends — /settings/close-friends
 *
 * Deep link: instaclone://settings/close-friends
 *
 * The green list for stories. Add and remove write the store and PATCH
 * /api/settings/closeFriends. Tapping a row opens that profile.
 */
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsEmpty,
  SettingsGroup,
  SettingsInlineButton,
  SettingsNote,
  SettingsScreen,
  SettingsUserRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export default function CloseFriendsScreen() {
  const palette = useSettingsPalette();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const closeFriends = useSettingsStore((state) => state.closeFriends);
  const toggleInList = useSettingsStore((state) => state.toggleInList);
  const { notice, show } = useNotice();
  const [query, setQuery] = useState('');

  const needle = query.trim().toLowerCase();
  const matches = (username: string) =>
    !needle ||
    username.toLowerCase().includes(needle) ||
    (users[username]?.displayName ?? '').toLowerCase().includes(needle);
  const candidates = Object.keys(users).filter(
    (username) => username !== me && !closeFriends.includes(username) && matches(username)
  );

  return (
    <SettingsScreen title="Close friends" subtitle={`${closeFriends.length} people`}>
      <View style={[styles.banner, { backgroundColor: palette.row, borderColor: palette.border }]}>
        <SettingsNote
          text="Only your close friends see a story shared with this list. They get a green ring around your story."
          icon="star-outline"
        />
      </View>

      <View style={[styles.search, { backgroundColor: palette.row, borderColor: palette.border }]}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search people"
          placeholderTextColor={palette.secondary}
          style={[styles.searchInput, { color: palette.text }]}
          autoCapitalize="none"
          accessibilityLabel="Search close friends"
        />
      </View>

      <SectionHeader title="On your list" />
      <SettingsGroup footer="Removing someone does not unfollow them. They just stop seeing close-friend stories.">
        {closeFriends.length === 0 ? (
          <SettingsEmpty text="No close friends yet. Add someone below." icon="star-outline" />
        ) : (
          closeFriends.map((username) => (
            <SettingsUserRow
              key={username}
              avatar={users[username]?.avatar}
              username={username}
              name={users[username]?.displayName}
              onPress={() => go(`/profile/${username}`)}
              right={
                <SettingsInlineButton
                  label="Remove"
                  destructive
                  onPress={() => {
                    toggleInList('closeFriends', username);
                    show(`@${username} removed from close friends`);
                  }}
                  accessibilityLabel={`Remove ${username} from close friends`}
                />
              }
            />
          ))
        )}
      </SettingsGroup>

      <SectionHeader title="Add people" />
      <SettingsGroup>
        {candidates.length === 0 ? (
          <SettingsEmpty text="Everyone you follow is already on the list." icon="people-outline" />
        ) : (
          candidates.map((username) => (
            <SettingsUserRow
              key={username}
              avatar={users[username]?.avatar}
              username={username}
              name={users[username]?.displayName}
              onPress={() => go(`/profile/${username}`)}
              right={
                <SettingsInlineButton
                  label="Add"
                  onPress={() => {
                    toggleInList('closeFriends', username);
                    show(`@${username} added to close friends`);
                  }}
                  accessibilityLabel={`Add ${username} to close friends`}
                />
              }
            />
          ))
        )}
      </SettingsGroup>
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  search: { marginHorizontal: 16, marginTop: 14, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12 },
  searchInput: { minHeight: 44, fontSize: 15 },
  banner: {
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingBottom: 12,
  },
});
