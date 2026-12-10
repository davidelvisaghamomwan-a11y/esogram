/**
 * Search settings — /search/settings
 *
 * Deep link: instaclone://search/settings
 *
 * Two controls, the same two Instagram puts under Search:
 *   Clear search history   removes every saved query from this device
 *   Pause search history   stops new queries from being saved
 *
 * The count under the toggle makes the state visible without opening the main
 * screen. The switch is bound to `store/searchStore.ts`.
 */
import { View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { MAX_SEARCH_HISTORY, useSearchStore } from '@/store/searchStore';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { confirm } from '@/utils/confirm';

export default function SearchSettingsScreen() {
  const theme = useTheme();
  const history = useSearchStore((state) => state.history);
  const paused = useSearchStore((state) => state.paused);
  const setPaused = useSearchStore((state) => state.setPaused);
  const clearHistory = useSearchStore((state) => state.clearHistory);
  const { notice, show } = useNotice();

  const askClear = async () => {
    const ok = await confirm({
      title: 'Clear search history?',
      message: 'Every saved search is removed from this device. There is no undo.',
      confirmLabel: 'Clear',
      destructive: true,
    });
    if (!ok) return;
    clearHistory();
    show('Search history cleared');
  };

  return (
    <SettingsScreen title="Search settings" subtitle="Search history">
      <SectionHeader title="Search history" />
      <SettingsGroup
        footer={`Up to ${MAX_SEARCH_HISTORY} searches stay on this device. Nothing is sent to anyone.`}>
        <SettingsToggleRow
          title="Pause search history"
          subtitle={paused ? 'New searches are not saved.' : 'New searches are saved on this device.'}
          icon="pause-circle-outline"
          value={paused}
          onChange={(value) => {
            setPaused(value);
            show(value ? 'Search history paused' : 'Search history on');
          }}
        />
        <SettingsRow
          title="Clear search history"
          subtitle={`${history.length} ${history.length === 1 ? 'search' : 'searches'} saved`}
          destructive
          showChevron={false}
          onPress={() => void askClear()}
        />
      </SettingsGroup>

      <SettingsNote
        text={
          history.length > 0
            ? `${history.length} ${history.length === 1 ? 'search' : 'searches'} saved. ${paused ? 'Pausing keeps them but records nothing new.' : 'Clear them any time.'}`
            : 'No searches are saved right now.'
        }
        icon="time-outline"
      />

      <SettingsNote
        text="Search looks at the accounts, posts and reels on this device. It does not send your words to a server."
        icon="lock-closed-outline"
      />

      <View style={{ height: 12, backgroundColor: theme.background }} />
      <Notice message={notice} />
    </SettingsScreen>
  );
}
