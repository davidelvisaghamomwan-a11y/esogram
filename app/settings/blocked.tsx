/**
 * Blocked users — /settings/blocked
 *
 * Deep link: instaclone://settings/blocked
 *
 * Search, open a blocked profile, and unblock after a confirm. Unblock removes
 * the handle from `profileStore.blocked`, so the profile, comments and the
 * notification list all react at once (DELETE /block/:id online).
 */
import { useMemo, useState } from 'react';
import { FlatList } from 'react-native';
import { useProfileStore } from '@/store/profileStore';
import {
  SectionHeader,
  SettingsEmpty,
  SettingsGroup,
  SettingsInlineButton,
  SettingsNote,
  SettingsScreen,
  SettingsSearchField,
  SettingsUserRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

export default function BlockedUsersScreen() {
  const blocked = useProfileStore((state) => state.blocked);
  const users = useProfileStore((state) => state.users);
  const unblock = useProfileStore((state) => state.unblock);
  const { notice, show } = useNotice();
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return blocked.filter((username) =>
      needle
        ? username.toLowerCase().includes(needle) ||
          (users[username]?.displayName ?? '').toLowerCase().includes(needle)
        : true
    );
  }, [blocked, users, query]);

  const confirmUnblock = async (username: string) => {
    const ok = await confirm({
      title: `Unblock @${username}?`,
      message: 'They can find your profile and posts again, and they can message you.',
      confirmLabel: 'Unblock',
    });
    if (!ok) return;
    unblock(username);
    show(`@${username} unblocked`);
  };

  return (
    <SettingsScreen title="Blocked" subtitle={`${blocked.length} blocked`} scroll={false}>
      <SettingsSearchField value={query} onChangeText={setQuery} placeholder="Search blocked accounts" />
      <FlatList
        data={rows}
        keyExtractor={(item) => item}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 40 }}
        ListHeaderComponent={
          <>
            <SectionHeader title="Blocked accounts" />
            <SettingsGroup>
              {rows.length === 0 ? (
                <SettingsEmpty
                  text={
                    blocked.length === 0
                      ? 'You have not blocked anyone.'
                      : 'No blocked account matches that search.'
                  }
                  icon="ban-outline"
                />
              ) : null}
            </SettingsGroup>
          </>
        }
        renderItem={({ item }) => (
          <SettingsUserRow
            avatar={users[item]?.avatar}
            username={item}
            name={users[item]?.displayName ?? 'Blocked account'}
            onPress={() => go(`/profile/${item}`)}
            right={
              <SettingsInlineButton
                label="Unblock"
                onPress={() => confirmUnblock(item)}
                accessibilityLabel={`Unblock ${item}`}
              />
            }
          />
        )}
        ListFooterComponent={
          <>
            <SettingsNote text="Blocking removes their follows and likes from your account. They are not told." icon="information-circle-outline" />
            <SettingsNote text="Opening a blocked profile shows only the handle and the unblock action." icon="person-outline" />
          </>
        }
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}
