/**
 * Privacy — /settings/privacy
 *
 * Deep link: esogram://settings/privacy
 *
 * Private account is stored twice on purpose: `profileStore.setPrivate` draws
 * the lock on the profile, and `settingsStore` keeps the switch value with the
 * rest of the settings. Both write PATCH /users/me { is_private }.
 */
import { Alert, StyleSheet, View } from 'react-native';
import { useSettingsStore } from '@/store/settingsStore';
import { useProfileStore } from '@/store/profileStore';
import { usePrivateStore } from '@/store/privateStore';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';
import { showAdPrivacyOptions } from '@/lib/ads/mobileAds';

export default function PrivacySettingsScreen() {
  const me = useProfileStore((state) => state.me);
  const account = useProfileStore((state) => state.users[state.me]);
  const setPrivate = useProfileStore((state) => state.setPrivate);
  const blocked = useProfileStore((state) => state.blocked);

  const settings = useSettingsStore();
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const mutedUsers = useBlockMuteStore((state) => state.muted);
  const { notice, show } = useNotice();

  const privateStore = usePrivateStore();
  const accountType = useSettingsStore((state) => state.accountType);
  const pending = privateStore.followRequests.length;

  const openAdPrivacyOptions = () => {
    void showAdPrivacyOptions().catch((error) => {
      Alert.alert(
        'Ad privacy settings',
        error instanceof Error ? error.message : 'Your ad privacy choices could not be opened.'
      );
    });
  };
  const business = accountType !== 'personal';

  /**
   * Private toggle:
   *   - ON asks first, then PATCH /users/me/private.
   *   - OFF asks, then accepts every pending request at once (Instagram's rule).
   *   - A Business or Creator account cannot be private; the alert offers the
   *     account-type screen instead of a dead switch.
   */
  const togglePrivate = (value: boolean) => {
    if (business && value) {
      Alert.alert('Business accounts must be public', 'Switch to a Personal account first, then turn on Private.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Account type', onPress: () => go('/settings/account-type') },
      ]);
      return;
    }
    Alert.alert(
      value ? 'Make account private?' : 'Make account public?',
      value
        ? 'Only people you approve can see your posts and stories. Existing followers stay.'
        : pending
          ? `${pending} waiting request${pending === 1 ? '' : 's'} will be accepted automatically.`
          : 'Anyone can see your posts and stories.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: value ? 'Make Private' : 'Make Public',
          onPress: () => {
            void privateStore.togglePrivate(value).then(({ autoAccepted }) => {
              setPrivate(value);
              updateSetting('privateAccount', value);
              show(
                value
                  ? 'Your account is now private'
                  : `Your account is now public${autoAccepted ? ` · ${autoAccepted} request${autoAccepted === 1 ? '' : 's'} accepted` : ''}`
              );
            });
          },
        },
      ]
    );
  };

  return (
    <SettingsScreen title="Privacy">
      <SectionHeader title="Who can see your content" />
      <SettingsGroup footer="A private account needs follow requests. Your profile shows a lock next to the handle.">
        <SettingsToggleRow
          title="Private account"
          subtitle="Only people you approve can see your posts and stories."
          icon="lock-closed-outline"
          value={account?.isPrivate ?? settings.privateAccount}
          onChange={togglePrivate}
        />
        <SettingsRow
          title="Tags"
          subtitle="Who can tag you and tag approval"
          icon="pricetag-outline"
          onPress={() => go('/settings/tags')}
        />
        <SettingsRow
          title="Location"
          subtitle="Add by default, story sticker, device access"
          icon="location-outline"
          onPress={() => go('/settings/location')}
        />
        <SettingsRow
          title="Follow requests"
          subtitle="People waiting to follow your private account"
          icon="person-add-outline"
          value={`${privateStore.followRequests.length}`}
          onPress={() => go('/notifications/follow-requests')}
        />
        <SettingsRow
          title="Close friends"
          subtitle="A smaller list for stories"
          icon="star-outline"
          value={`${settings.closeFriends.length}`}
          onPress={() => go('/story/audience-close-friends?from=settings')}
        />
        <SettingsRow
          title="Hide story from"
          icon="eye-off-outline"
          value={`${settings.hideStoryFrom.length}`}
          onPress={() => go('/story/hide-from?from=settings')}
        />
        <SettingsRow
          title="Blocked"
          icon="ban-outline"
          value={`${blocked.length}`}
          onPress={() => go('/settings/blocked')}
        />
        <SettingsRow
          title="Blocking settings"
          subtitle="Block + unfollow default, hidden blocked comments"
          icon="shield-outline"
          onPress={() => go('/settings/privacy/blocked')}
        />
        <SettingsRow
          title="Restricted accounts"
          subtitle="Their comments stay hidden until you approve them"
          icon="alert-circle-outline"
          value={`${settings.restricted.length}`}
          onPress={() => go('/settings/restricted')}
        />
        <SettingsRow
          title="Muted accounts"
          icon="notifications-off-outline"
          value={`${mutedUsers.length}`}
          onPress={() => go('/settings/muted')}
        />
      </SettingsGroup>

      {business ? (
        <SettingsNote
          text="This is a Business or Creator account. Business accounts must stay public; switch to Personal to use Private."
          icon="briefcase-outline"
        />
      ) : null}

      <SectionHeader title="Activity and re-sharing" />
      <SettingsGroup>
        <SettingsToggleRow
          title="Show activity status"
          subtitle="Let people see when you were last active."
          icon="radio-outline"
          value={settings.activityStatus}
          onChange={(value) => updateSetting('activityStatus', value)}
        />
        <SettingsToggleRow
          title="Show read receipts"
          subtitle="Let people see when you read their message."
          icon="checkmark-done-outline"
          value={settings.readReceipts}
          onChange={(value) => updateSetting('readReceipts', value)}
        />
        <SettingsToggleRow
          title="Allow photo remixes"
          subtitle="Let others remix your photos and reels."
          icon="repeat-outline"
          value={settings.allowRemixes}
          onChange={(value) => updateSetting('allowRemixes', value)}
        />
        <SettingsToggleRow
          title="Allow story sharing"
          subtitle="Let people share your public story in a message."
          icon="share-social-outline"
          value={settings.allowStorySharing}
          onChange={(value) => updateSetting('allowStorySharing', value)}
        />
        <SettingsToggleRow
          title="Hide like counts"
          subtitle="Hide the number of likes on your posts."
          icon="heart-outline"
          value={settings.hideLikeCounts}
          onChange={(value) => updateSetting('hideLikeCounts', value)}
        />
        <SettingsToggleRow
          title="Suggest account to others"
          subtitle="Let Instagram suggest this account to people with similar interests."
          icon="people-outline"
          value={settings.suggestAccount}
          onChange={(value) => updateSetting('suggestAccount', value)}
        />
      </SettingsGroup>

      <SectionHeader title="Words to hide" />
      <SettingsGroup footer="Comments with these words are hidden until you approve them.">
        <SettingsToggleRow
          title="Hide offensive comments"
          subtitle="Filter comments that people often report."
          icon="shield-outline"
          value={settings.hideOffensiveComments}
          onChange={(value) => updateSetting('hideOffensiveComments', value)}
        />
        <SettingsRow
          title="Custom words"
          subtitle="Add words or phrases to hide."
          icon="text-outline"
          value={`${settings.commentKeywords.length}`}
          onPress={() => go('/settings/comments')}
        />
      </SettingsGroup>
      <SettingsNote text={`Signed in as @${me}. These choices apply to this account, not the device.`} />
      <SettingsNote
        text="A private account shows a lock on the profile. People must send a follow request to see your posts."
        icon="lock-closed-outline"
      />

      <SectionHeader title="Advertising privacy" />
      <SettingsGroup footer="You can review, change or withdraw your Google advertising consent here. Your choice is checked by Google when Esogram starts; the form only appears when Google requires it.">
        <SettingsRow
          title="Ad privacy choices"
          subtitle="Review or change your European advertising consent"
          icon="shield-checkmark-outline"
          onPress={openAdPrivacyOptions}
        />
      </SettingsGroup>

      <View style={styles.spacer} />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  spacer: { height: 18 },
});
