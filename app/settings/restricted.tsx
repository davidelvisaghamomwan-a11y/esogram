/**
 * Restricted accounts — /settings/restricted
 *
 * Deep link: instaclone://settings/restricted
 *
 * A restricted account's comments stay hidden until you approve them, and their
 * messages move to Requests. Restrict and unrestrict are instant.
 */
import { StyleSheet, View } from 'react-native';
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

export default function RestrictedScreen() {
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const restricted = useSettingsStore((state) => state.restricted);
  const toggleInList = useSettingsStore((state) => state.toggleInList);
  const { notice, show } = useNotice();

  const candidates = Object.keys(users).filter(
    (username) => username !== me && !restricted.includes(username)
  );

  return (
    <SettingsScreen title="Restricted accounts" subtitle={`${restricted.length} restricted`}>
      <SectionHeader title="Restricted" />
      <SettingsGroup footer="Restricted people are not told. Their comments only show to them until you approve them.">
        {restricted.length === 0 ? (
          <SettingsEmpty text="You have not restricted anyone." icon="alert-circle-outline" />
        ) : (
          restricted.map((username) => (
            <SettingsUserRow
              key={username}
              avatar={users[username]?.avatar}
              username={username}
              name={users[username]?.displayName}
              onPress={() => go(`/profile/${username}`)}
              right={
                <SettingsInlineButton
                  label="Unrestrict"
                  onPress={() => {
                    toggleInList('restricted', username);
                    show(`@${username} unrestricted`);
                  }}
                  accessibilityLabel={`Unrestrict ${username}`}
                />
              }
            />
          ))
        )}
      </SettingsGroup>

      <SectionHeader title="Restrict someone" />
      <SettingsGroup>
        {candidates.length === 0 ? (
          <SettingsEmpty text="Everyone is already restricted." icon="people-outline" />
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
                  label="Restrict"
                  onPress={() => {
                    toggleInList('restricted', username);
                    show(`@${username} restricted`);
                  }}
                  accessibilityLabel={`Restrict ${username}`}
                />
              }
            />
          ))
        )}
      </SettingsGroup>
      <SettingsNote text="To stop all contact, block the account instead. Blocking is stronger than restricting." icon="ban-outline" />
      <View style={styles.spacer} />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  spacer: { height: 18 },
});
