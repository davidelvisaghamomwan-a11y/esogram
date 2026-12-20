/**
 * Ad preferences — /settings/account-center/ads
 *   esogram://settings/account-center/ads
 *
 * Shows why an ad appears and lets the viewer hide a topic. Topics are saved in
 * the settings store for this account.
 */
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { useSettingsStore } from '@/store/settingsStore';
import { go } from '@/utils/navigation';

const TOPICS = ['Travel', 'Food', 'Fitness', 'Beauty', 'Technology'];

export default function AdPreferencesScreen() {
  const { notice, show } = useNotice();
  const hidden = useSettingsStore((state) => state.hiddenAdTopics);
  const updateSetting = useSettingsStore((state) => state.updateSetting);

  return (
    <SettingsScreen title="Ad preferences">
      <SectionHeader title="Why you see this ad" />
      <SettingsNote
        icon="information-circle-outline"
        text="An ad can use your activity on Esogram, your location region and the accounts you follow. It never uses a private message."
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
              const next = value
                ? hidden.filter((row) => row !== topic)
                : Array.from(new Set([...hidden, topic]));
              updateSetting('hiddenAdTopics', next);
              show(value ? `${topic} ads on` : `${topic} ads hidden`);
            }}
          />
        ))}
      </SettingsGroup>

      <SectionHeader title="Ad settings" />
      <SettingsGroup>
        <SettingsRow
          title="Ad settings"
          subtitle="Coins, rewarded ads and ad controls"
          icon="options-outline"
          onPress={() => go('/ads/settings')}
        />
      </SettingsGroup>
      <Notice message={notice} />
    </SettingsScreen>
  );
}
