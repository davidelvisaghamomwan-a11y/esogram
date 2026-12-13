/**
 * Connected experiences — /settings/account-center/connected
 *   esogram://settings/account-center/connected
 *
 * The profile sync switch and the Facebook login switch. They are local
 * preferences.
 */
import { useState } from 'react';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';

export default function ConnectedExperiencesScreen() {
  const { notice, show } = useNotice();
  const [syncProfile, setSyncProfile] = useState(true);
  const [metaLogin, setMetaLogin] = useState(false);

  return (
    <SettingsScreen title="Connected experiences">
      <SectionHeader title="Sync across apps" />
      <SettingsGroup>
        <SettingsToggleRow
          title="Sync profile info"
          subtitle="Keep name and photo in step"
          icon="sync-outline"
          value={syncProfile}
          onChange={setSyncProfile}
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
            setMetaLogin(value);
            show(value ? 'Facebook login on' : 'Facebook login off');
          }}
        />
      </SettingsGroup>

      <SettingsNote
        icon="information-circle-outline"
        text="Turning off a switch does not delete the connected account. Use Accounts Center to disconnect it."
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}
