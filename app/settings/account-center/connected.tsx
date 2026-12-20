/**
 * Connected experiences — /settings/account-center/connected
 *   esogram://settings/account-center/connected
 *
 * The profile sync switch and the Facebook login switch. They are saved in the
 * settings store for this account.
 */
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { useSettingsStore } from '@/store/settingsStore';

export default function ConnectedExperiencesScreen() {
  const { notice, show } = useNotice();
  const syncProfile = useSettingsStore((state) => state.syncProfile);
  const metaLogin = useSettingsStore((state) => state.facebookLogin);
  const updateSetting = useSettingsStore((state) => state.updateSetting);

  return (
    <SettingsScreen title="Connected experiences">
      <SectionHeader title="Sync across apps" />
      <SettingsGroup>
        <SettingsToggleRow
          title="Sync profile info"
          subtitle="Keep name and photo in step"
          icon="sync-outline"
          value={syncProfile}
          onChange={(value) => {
            updateSetting('syncProfile', value);
            show(value ? 'Profile sync on' : 'Profile sync off');
          }}
        />
      </SettingsGroup>

      <SectionHeader title="Login" />
      <SettingsGroup>
        <SettingsToggleRow
          title="Facebook login preferences"
          subtitle="Manage connected login settings"
          icon="key-outline"
          value={metaLogin}
          onChange={(value) => {
            updateSetting('facebookLogin', value);
            show(value ? 'Facebook login on' : 'Facebook login off');
          }}
        />
      </SettingsGroup>

      <SettingsNote
        icon="information-circle-outline"
        text="Turning off a switch does not delete the connected account. Use Connected accounts in Settings and activity to disconnect it."
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}
