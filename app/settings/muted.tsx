/**
 * Muted accounts — /settings/muted
 *
 * Deep link: instaclone://settings/muted
 *
 * The mute list is owned by `notificationStore`: muting from an Activity row
 * hides that person's notifications. Unmuting here brings them back.
 */
import { StyleSheet, View } from 'react-native';
import { useProfileStore } from '@/store/profileStore';
import { useNotificationStore } from '@/store/notificationStore';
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

export default function MutedScreen() {
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const mutedUsers = useNotificationStore((state) => state.mutedUsers);
  const unmuteUser = useNotificationStore((state) => state.unmuteUser);
  const { notice, show } = useNotice();

  return (
    <SettingsScreen title="Muted accounts" subtitle={`${mutedUsers.length} muted`}>
      <SectionHeader title="Muted" />
      <SettingsGroup footer="Muting hides that person's posts and stories from your feed. They are not told.">
        {mutedUsers.length === 0 ? (
          <SettingsEmpty
            text="You have not muted anyone. Mute a person from the ... menu on their post or profile."
            icon="notifications-off-outline"
          />
        ) : (
          mutedUsers.map((username) => (
            <SettingsUserRow
              key={username}
              avatar={users[username]?.avatar}
              username={username}
              name={users[username]?.displayName}
              onPress={() => go(`/profile/${username}`)}
              right={
                <SettingsInlineButton
                  label="Unmute"
                  onPress={() => {
                    unmuteUser(username);
                    show(`@${username} unmuted`);
                  }}
                  accessibilityLabel={`Unmute ${username}`}
                />
              }
            />
          ))
        )}
      </SettingsGroup>
      <SettingsNote text={`Muted accounts for @${me} are stored on this device until the Worker route is live.`} />
      <View style={styles.spacer} />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  spacer: { height: 18 },
});
