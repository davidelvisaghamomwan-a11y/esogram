/**
 * Call settings — /settings/calls
 *   instaclone://settings/calls
 *
 * Who can call, audio/video switches, history, ringtone, vibration, data saver
 * and the blocked-accounts link.
 */
import { StyleSheet, View } from 'react-native';
import { useCallStore } from '@/store/callStore';
import { useProfileStore } from '@/store/profileStore';
import { CALL_RINGTONES } from '@/lib/mockCalls';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsPickerRow,
  SettingsRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

const ALLOW = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'followers', label: 'Followers' },
  { value: 'nobody', label: 'Nobody' },
];

const RINGTONES = CALL_RINGTONES.map((ringtone) => ({
  value: ringtone.id,
  label: ringtone.label,
}));

export default function CallSettingsScreen() {
  const settings = useCallStore((state) => state.settings);
  const updateSettings = useCallStore((state) => state.updateSettings);
  const blocked = useProfileStore((state) => state.blocked);
  const { notice, show } = useNotice();

  return (
    <SettingsScreen title="Calls">
      <SectionHeader title="Who can call" />
      <SettingsGroup footer="When calls are off, the person sees “User unavailable”.">
        <SettingsPickerRow
          title="Allow calls from"
          subtitle="Audio and video calls"
          icon="call-outline"
          value={settings.allowCalls}
          options={ALLOW}
          onChange={(value) => updateSettings({ allowCalls: value as typeof settings.allowCalls })}
        />
        <SettingsToggleRow
          title="Audio calls"
          subtitle="Allow incoming audio calls"
          icon="call-outline"
          value={settings.audioCalls}
          onChange={(value) => updateSettings({ audioCalls: value })}
        />
        <SettingsToggleRow
          title="Video calls"
          subtitle="Allow incoming video calls"
          icon="videocam-outline"
          value={settings.videoCalls}
          onChange={(value) => updateSettings({ videoCalls: value })}
        />
      </SettingsGroup>

      <SectionHeader title="Call history" />
      <SettingsGroup footer="A hidden history stays on this device. It is not deleted.">
        <SettingsToggleRow
          title="Show call history"
          subtitle="See calls in Direct"
          icon="time-outline"
          value={settings.showHistory}
          onChange={(value) => updateSettings({ showHistory: value })}
        />
        <SettingsRow
          title="Open call history"
          subtitle="All, missed, audio and video"
          icon="list-outline"
          onPress={() => go('/direct/call/history')}
        />
      </SettingsGroup>

      <SectionHeader title="Sound and data" />
      <SettingsGroup>
        <SettingsPickerRow
          title="Ringtone"
          subtitle="Plays for an incoming call"
          icon="musical-notes-outline"
          value={settings.ringtone}
          options={RINGTONES}
          onChange={(value) => {
            updateSettings({ ringtone: value });
            show('Ringtone updated');
          }}
        />
        <SettingsToggleRow
          title="Vibration"
          subtitle="Buzz when a call comes in"
          icon="phone-portrait-outline"
          value={settings.vibration}
          onChange={(value) => updateSettings({ vibration: value })}
        />
        <SettingsToggleRow
          title="Data saver for calls"
          subtitle="Use lower-quality video"
          icon="cellular-outline"
          value={settings.dataSaver}
          onChange={(value) => updateSettings({ dataSaver: value })}
        />
      </SettingsGroup>

      <SectionHeader title="Blocked accounts" />
      <SettingsGroup>
        <SettingsRow
          title="Blocked accounts"
          subtitle={`${blocked.length} blocked · they cannot call you`}
          icon="ban-outline"
          onPress={() => go('/settings/blocked')}
        />
      </SettingsGroup>
      <SettingsNote
        icon="lock-closed-outline"
        text="Calls are end-to-end encrypted. A blocked account cannot call you and sees “User unavailable”."
      />
      <View style={styles.spacer} />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  spacer: { height: 16 },
});
