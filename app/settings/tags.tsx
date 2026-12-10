/**
 * Tags and mentions — /settings/tags
 *
 * Deep link: instaclone://settings/tags
 *
 * Two separate audiences (tags, mentions) and an approval switch for tags.
 */
import { StyleSheet, View } from 'react-native';
import { useSettingsStore, type Audience } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsPickerRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';

const AUDIENCE_OPTIONS: { value: Audience; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'followers', label: 'People you follow' },
  { value: 'off', label: 'No one' },
];

export default function TagSettingsScreen() {
  const settings = useSettingsStore();
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const { notice } = useNotice();

  return (
    <SettingsScreen title="Tags and mentions">
      <SectionHeader title="Tags" />
      <SettingsGroup footer="When someone tags you, the post appears in the Photos of you tab on your profile.">
        <SettingsPickerRow
          title="Who can tag you"
          icon="pricetag-outline"
          value={settings.tagsFrom}
          options={AUDIENCE_OPTIONS}
          onChange={(value) => updateSetting('tagsFrom', value as Audience)}
        />
        <SettingsToggleRow
          title="Manually approve tags"
          subtitle="Review each tag before it shows on your profile."
          icon="checkmark-circle-outline"
          value={settings.manualTagReview}
          onChange={(value) => updateSetting('manualTagReview', value)}
        />
      </SettingsGroup>

      <SectionHeader title="Mentions" />
      <SettingsGroup footer="A mention puts @yourname in a caption or comment. It always sends an Activity notification.">
        <SettingsPickerRow
          title="Who can mention you"
          icon="at-outline"
          value={settings.mentionsFrom}
          options={AUDIENCE_OPTIONS}
          onChange={(value) => updateSetting('mentionsFrom', value as Audience)}
        />
      </SettingsGroup>
      <SettingsNote text="Tags and mentions from blocked accounts are always hidden." icon="ban-outline" />
      <View style={styles.spacer} />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  spacer: { height: 18 },
});
