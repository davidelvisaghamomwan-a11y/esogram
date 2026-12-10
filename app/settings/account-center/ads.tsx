/**
 * Ad preferences — /settings/account-center/ads
 *   instaclone://settings/account-center/ads
 *
 * Shows why an ad appears and lets the viewer hide a topic. Topics are kept on
 * this device; a real build sends them to the ad service.
 */
import { useState } from 'react';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';

const TOPICS = ['Travel', 'Food', 'Fitness', 'Beauty', 'Technology'];

export default function AdPreferencesScreen() {
  const { notice, show } = useNotice();
  const [hidden, setHidden] = useState<string[]>([]);

  return (
    <SettingsScreen title="Ad preferences">
      <SectionHeader title="Why you see this ad" />
      <SettingsNote
        icon="information-circle-outline"
        text="An ad can use your activity on Instagram, your location region and the accounts you follow. It never uses a private message."
      />

      <SectionHeader title="Hide ad topics" />
      <SettingsGroup footer="Hidden topics stop appearing in your feed for this account.">
        {TOPICS.map((topic) => (
          <SettingsToggleRow
            key={topic}
            title={topic}
            subtitle={hidden.includes(topic) ? 'Hidden' : 'Shown in ads'}
            icon="pricetag-outline"
            value={!hidden.includes(topic)}
            onChange={(value) => {
              setHidden((rows) => (value ? rows.filter((row) => row !== topic) : [...rows, topic]));
              show(value ? `${topic} ads on` : `${topic} ads hidden`);
            }}
          />
        ))}
      </SettingsGroup>

      <SectionHeader title="Ad settings" />
      <SettingsGroup>
        <SettingsRow
          title="Ad activity"
          subtitle="See the advertisers that reached you"
          icon="time-outline"
          onPress={() => show('Ad activity is empty for this demo')}
        />
      </SettingsGroup>
      <Notice message={notice} />
    </SettingsScreen>
  );
}
