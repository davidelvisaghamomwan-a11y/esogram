/**
 * Follow settings — /settings/follow
 *
 * Deep link: instaclone://settings/follow
 *
 * Three switches and the three sub-lists people need while managing follows:
 * blocked accounts, close friends and muted accounts.
 */
import { StyleSheet, View } from 'react-native';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { useTheme } from '@/lib/theme';
import { useFollowStore } from '@/store/followStore';
import { useProfileStore } from '@/store/profileStore';
import { usePrivateStore } from '@/store/privateStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useNotificationStore } from '@/store/notificationStore';
import { go } from '@/utils/navigation';

export default function FollowSettingsScreen() {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const account = useProfileStore((state) => state.users[state.me]);
  const requested = usePrivateStore((state) => state.requested);
  const incoming = usePrivateStore((state) => state.followRequests);
  const closeFriends = useSettingsStore((state) => state.closeFriends);
  const muted = useNotificationStore((state) => state.mutedUsers);
  const preferences = useFollowStore((state) => state.preferences);
  const setPreference = useFollowStore((state) => state.setPreference);
  const { notice, show } = useNotice();

  const privateAccount = Boolean(account?.isPrivate);

  const update = <K extends keyof typeof preferences>(
    key: K,
    value: (typeof preferences)[K]
  ) => {
    setPreference(key, value);
    show('Setting saved');
  };

  return (
    <SettingsScreen title="Follow and followers">
      <SectionHeader title="Who can follow you" />
      <SettingsGroup footer="A private account reviews every follow request. A public account does not send requests.">
        <SettingsToggleRow
          title="Allow follow requests"
          subtitle={
            privateAccount
              ? preferences.allowFollowRequests
                ? 'Everyone can ask to follow your private account.'
                : 'Nobody can send you a new follow request.'
              : 'Your account is public, so anyone can follow you now.'
          }
          icon="person-add-outline"
          value={preferences.allowFollowRequests}
          onChange={(value) => update('allowFollowRequests', value)}
          disabled={!privateAccount}
        />
        <SettingsRow
          title="Follow requests"
          subtitle="People waiting for your answer"
          icon="mail-unread-outline"
          value={`${incoming.length}`}
          onPress={() => go('/notifications/follow-requests')}
        />
        <SettingsRow
          title="Edit profile privacy"
          subtitle="Switch between a public and private account"
          icon="lock-closed-outline"
          onPress={() => go('/settings/privacy')}
        />
      </SettingsGroup>

      <SectionHeader title="Your lists" />
      <SettingsGroup>
        <SettingsRow
          title="Blocked"
          subtitle="They cannot find you, and both follows are removed"
          icon="ban-outline"
          onPress={() => go('/settings/blocked')}
        />
        <SettingsRow
          title="Close friends"
          subtitle="The smaller list for stories"
          icon="star-outline"
          value={`${closeFriends.length}`}
          onPress={() => go('/settings/close-friends')}
        />
        <SettingsRow
          title="Muted accounts"
          subtitle="Their posts stay out of your feed"
          icon="notifications-off-outline"
          value={`${muted.length}`}
          onPress={() => go('/settings/muted')}
        />
        <SettingsRow
          title="Following categories"
          subtitle="Least interacted, most shown and close friends"
          icon="options-outline"
          onPress={() => go(`/profile/${me}/following/categories`)}
        />
      </SettingsGroup>

      <SectionHeader title="On the followers list" />
      <SettingsGroup footer="These choices only change labels and suggestions. They never hide a follow by themselves.">
        <SettingsRow
          title="Suggested accounts"
          subtitle="Feed, profile, contacts and location"
          icon="sparkles-outline"
          onPress={() => go('/settings/suggested')}
        />
        <SettingsToggleRow
          title="Show suggested people"
          subtitle="Show people you may know under a follower list"
          icon="people-outline"
          value={preferences.showSuggestedPeople}
          onChange={(value) => update('showSuggestedPeople', value)}
        />
        <SettingsToggleRow
          title='Show "Follows you" label'
          subtitle="Say when someone in a list follows you back"
          icon="return-up-back-outline"
          value={preferences.showFollowsYou}
          onChange={(value) => update('showFollowsYou', value)}
        />
      </SettingsGroup>

      <SettingsNote
        text={`Signed in as @${me}. ${requested.length} outgoing request${requested.length === 1 ? '' : 's'} are waiting.`}
        icon="information-circle-outline"
      />
      <View style={[styles.rule, { backgroundColor: theme.border }]} />
      <SettingsNote
        text="Remove follower is silent. A removed person must follow again, and a private account must approve the new request."
        icon="shield-checkmark-outline"
      />
      <View style={styles.spacer} />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  rule: { height: StyleSheet.hairlineWidth, marginHorizontal: 16, marginTop: 12 },
  spacer: { height: 22 },
});
