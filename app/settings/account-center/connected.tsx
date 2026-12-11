/**
 * Connected experiences — /settings/account-center/connected
 *   instaclone://settings/account-center/connected
 *
 * The profile sync switch and the Meta login switch. They are local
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
          title="Use Facebook to log into Instagram"
          subtitle="One password for both apps"
          icon="key-outline"
          value={metaLogin}
          onChange={(value) => {
            setMetaLogin(value);
            show(value ? 'Meta login on' : 'Meta login off');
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
