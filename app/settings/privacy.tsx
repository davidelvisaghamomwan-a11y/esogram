/**
 * Privacy — /settings/privacy
 *
 * Deep link: esogram://settings/privacy
 *
 * Private account and re-sharing choices. Lists such as Blocked, Close friends
 * and Muted live in their own Settings rows, so they are not repeated here.
 */
import { StyleSheet, View } from 'react-native';
import { useSettingsStore } from '@/store/settingsStore';
import { useProfileStore } from '@/store/profileStore';
import { usePrivateStore } from '@/store/privateStore';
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
import { confirm } from '@/utils/confirm';

export default function PrivacySettingsScreen() {
  const account = useProfileStore((state) => state.users[state.me]);
  const setPrivate = useProfileStore((state) => state.setPrivate);

  const settings = useSettingsStore();
  const updateSetting = useSettingsStore((state) => state.updateSetting);

  const privateStore = usePrivateStore();
  const accountType = useSettingsStore((state) => state.accountType);
  const pending = privateStore.followRequests.length;
  const business = accountType !== 'personal';
  const { notice, show } = useNotice();

  const togglePrivate = async (value: boolean) => {
    if (business && value) {
      const openAccountType = await confirm({
        title: 'Business accounts must be public',
        message: 'Switch to a Personal account first, then turn on Private.',
        confirmLabel: 'Account type',
        cancelLabel: 'Not now',
      });
      if (openAccountType) go('/settings/account-type');
      return;
    }
    const ok = await confirm({
      title: value ? 'Make account private?' : 'Make account public?',
      message: value
        ? 'Only people you approve can see your posts and stories. Existing followers stay.'
        : pending
          ? `${pending} waiting request${pending === 1 ? '' : 's'} will be accepted automatically.`
          : 'Anyone can see your posts and stories.',
      confirmLabel: value ? 'Make Private' : 'Make Public',
      destructive: false,
    });
    if (!ok) return;
    try {
      const { autoAccepted } = await privateStore.togglePrivate(value);
      setPrivate(value);
      updateSetting('privateAccount', value);
      show(
        value
          ? 'Your account is now private'
          : `Your account is now public${autoAccepted ? ` · ${autoAccepted} request${autoAccepted === 1 ? '' : 's'} accepted` : ''}`
      );
    } catch {
      show('Could not update your private account setting. Try again.');
    }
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
          title="Blocking settings"
          subtitle="Block + unfollow default, hidden blocked comments"
          icon="shield-outline"
          onPress={() => go('/settings/privacy/blocked')}
        />
      </SettingsGroup>

      {business ? (
        <SettingsNote
          text="This is a Business or Creator account. Business accounts must stay public; switch to Personal to use Private."
          icon="briefcase-outline"
        />
      ) : null}

      <SectionHeader title="Posts and suggestions" />
      <SettingsGroup>
        <SettingsToggleRow
          title="Hide like counts"
          subtitle="Hide the number of likes on your posts."
          icon="heart-outline"
          value={settings.hideLikeCounts}
          onChange={(value) => updateSetting('hideLikeCounts', value)}
        />
        <SettingsToggleRow
          title="Suggest account to others"
          subtitle="Let Esogram suggest this account to people with similar interests."
          icon="people-outline"
          value={settings.suggestAccount}
          onChange={(value) => updateSetting('suggestAccount', value)}
        />
      </SettingsGroup>

      <SettingsNote
        text="Story sharing and remixes are in Story controls. Activity status and read receipts are in Messages."
        icon="chatbubble-ellipses-outline"
      />
      <View style={styles.spacer} />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  spacer: { height: 24 },
});
