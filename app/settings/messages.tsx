/**
 * Message settings — /settings/messages
 *
 * Deep link: instaclone://settings/messages
 * Message requests, receipts, activity status and the typing indicator.
 * Read receipts and activity status are the same switches as on Privacy.
 */
import { StyleSheet, View } from 'react-native';
import { useSettingsStore } from '@/store/settingsStore';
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

export default function MessageSettingsScreen() {
  const settings = useSettingsStore();
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const { notice, show } = useNotice();

  return (
    <SettingsScreen title="Messages">
      <SectionHeader title="Message controls" />
      <SettingsGroup
        footer="Requests from people you do not follow wait in the Requests folder. They cannot send photos or voice notes until you accept.">
        <SettingsToggleRow
          title="Message requests"
          subtitle="Put messages from people you do not follow in Requests."
          icon="mail-unread-outline"
          value={settings.messageRequests}
          onChange={(value) => updateSetting('messageRequests', value)}
        />
        <SettingsToggleRow
          title="Show read receipts"
          subtitle="When off, you also cannot see other people's receipts."
          icon="checkmark-done-outline"
          value={settings.readReceipts}
          onChange={(value) => {
            updateSetting('readReceipts', value);
            show(value ? 'Read receipts on' : 'Read receipts off');
          }}
        />
        <SettingsToggleRow
          title="Show activity status"
          subtitle="Show when you were last active in Direct."
          icon="radio-outline"
          value={settings.activityStatus}
          onChange={(value) => updateSetting('activityStatus', value)}
        />
        <SettingsToggleRow
          title="Typing indicator"
          subtitle="Show “typing…” while you write."
          icon="ellipsis-horizontal-circle-outline"
          value={settings.showTyping}
          onChange={(value) => updateSetting('showTyping', value)}
        />
        <SettingsRow
          title="Notes"
          subtitle="Row visibility, replies and muted people."
          icon="chatbubble-ellipses-outline"
          onPress={() => go('/settings/notes')}
        />
        <SettingsRow
          title="Calls"
          subtitle="Audio, video, history, ringtone and vibration."
          icon="call-outline"
          onPress={() => go('/settings/calls')}
        />
      </SettingsGroup>

      <SectionHeader title="Safety" />
      <SettingsGroup>
        <SettingsRow
          title="Blocked accounts"
          subtitle="Blocked people cannot message you."
          icon="ban-outline"
          onPress={() => go('/settings/blocked')}
        />
        <SettingsRow
          title="Hidden words"
          subtitle="Filter offensive words and phrases from requests."
          icon="text-outline"
          onPress={() => go('/settings/comments')}
        />
        <SettingsRow
          title="Restricted accounts"
          icon="alert-circle-outline"
          onPress={() => go('/settings/restricted')}
        />
      </SettingsGroup>
      <SettingsNote text="Direct messages are end-to-end private in the product. This demo keeps them on the device." icon="lock-closed-outline" />
      <View style={styles.spacer} />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  spacer: { height: 18 },
});
