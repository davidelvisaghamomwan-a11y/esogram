import { TagSettingsScreen } from '@/screens/TagSettingsScreen';
import { loadTagSettings, saveTagSettings } from '@/lib/tagApprovalApi';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { TagSettings } from '@/types/TagSettings';
import { goBack } from '@/utils/navigation';

async function save(settings: TagSettings) {
  await saveTagSettings(settings);
  useSettingsStore.setState({
    tagsFrom: settings.whoCanTagYou === 'following' ? 'followers' : settings.whoCanTagYou === 'noOne' ? 'off' : 'everyone',
    manualTagReview: settings.requireTagApproval,
  });
}

export default function TagSettingsRoute() {
  const account = useProfileStore((state) => state.me);
  return <TagSettingsScreen key={account} loadSettings={loadTagSettings} saveSettings={save} onBack={() => goBack('/settings/privacy')} />;
}
