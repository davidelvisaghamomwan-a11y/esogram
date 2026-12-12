/**
 * Hide story from — /settings/hide-story
 *
 * Deep link: esogram://settings/hide-story
 *
 * Every row is a toggle: checked means that person cannot see your stories.
 * The list is stored and sent with PATCH /api/settings/hideStoryFrom.
 */
import { useMemo, useState } from 'react';
import { ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsEmpty,
  SettingsGroup,
  SettingsScreen,
  SettingsSearchField,
  SettingsUserRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';

export default function HideStoryScreen() {
  const palette = useSettingsPalette();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const hidden = useSettingsStore((state) => state.hideStoryFrom);
  const setAudienceMember = useSettingsStore((state) => state.setStoryAudienceMember);
  const { notice, show } = useNotice();
  const [query, setQuery] = useState('');

  const people = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return Object.keys(users)
      .filter((username) => username !== me)
      .filter((username) =>
        needle
          ? username.toLowerCase().includes(needle) ||
            (users[username]?.displayName ?? '').toLowerCase().includes(needle)
          : true
      )
      .sort((a, b) => Number(hidden.includes(b)) - Number(hidden.includes(a)));
  }, [users, me, hidden, query]);

  return (
    <SettingsScreen title="Hide story from" scroll={false}>
      <SettingsSearchField
        value={query}
        onChangeText={setQuery}
        placeholder="Search people"
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <SectionHeader title={`Hidden from ${hidden.length} ${hidden.length === 1 ? 'person' : 'people'}`} />
        <SettingsGroup footer="Hidden people can still see your profile and posts, only not your stories.">
          {people.length === 0 ? (
            <SettingsEmpty text="No one matches that search." icon="search-outline" />
          ) : (
            people.map((username) => {
              const isHidden = hidden.includes(username);
              return (
                <SettingsUserRow
                  key={username}
                  avatar={users[username]?.avatar}
                  username={username}
                  subtitle={isHidden ? 'Hidden from your stories' : 'Can see your stories'}
                  onPress={() => void setAudienceMember('hideStoryFrom', username, !isHidden).then((ok) => {
                    if (!ok) show('Could not update story privacy. Try again.');
                  })}
                  right={
                    <Ionicons
                      name={isHidden ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={isHidden ? palette.accent : palette.border}
                    />
                  }
                />
              );
            })
          )}
        </SettingsGroup>
      </ScrollView>
      <Notice message={notice} />
    </SettingsScreen>
  );
}
