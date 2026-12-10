/**
 * Story controls — /settings/story-controls
 *
 * Deep link: instaclone://settings/story-controls
 *
 * Replies, sharing and remixes, plus the two audience lists that change who can
 * see a story at all.
 */
import { StyleSheet, View } from 'react-native';
import { useSettingsStore, type Audience } from '@/store/settingsStore';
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

const AUDIENCE_OPTIONS: { value: Audience; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'followers', label: 'People you follow' },
  { value: 'off', label: 'Off' },
];

export default function StoryControlSettingsScreen() {
  const settings = useSettingsStore();
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const { notice } = useNotice();

  return (
    <SettingsScreen title="Story controls">
      <SectionHeader title="Replies and sharing" />
      <SettingsGroup>
        <SettingsPickerRow
          title="Allow story replies"
          subtitle="Replies arrive in Direct."
          icon="chatbubble-ellipses-outline"
          value={settings.storyReplies}
          options={AUDIENCE_OPTIONS}
          onChange={(value) => updateSetting('storyReplies', value as Audience)}
        />
        <SettingsToggleRow
          title="Allow story sharing"
          subtitle="Let people share your story in a message."
          icon="share-social-outline"
          value={settings.allowStorySharing}
          onChange={(value) => updateSetting('allowStorySharing', value)}
        />
        <SettingsToggleRow
          title="Allow remixes"
          subtitle="Let people remix your reels and photos."
          icon="repeat-outline"
          value={settings.allowRemixes}
          onChange={(value) => updateSetting('allowRemixes', value)}
        />
      </SettingsGroup>

      <SectionHeader title="Audience" />
      <SettingsGroup>
        <SettingsRow
          title="Close friends"
          subtitle="Share a story with this list only."
          icon="star-outline"
          value={`${settings.closeFriends.length}`}
          onPress={() => go('/settings/close-friends')}
        />
        <SettingsRow
          title="Hide story from"
          subtitle="These people never see your stories."
          icon="eye-off-outline"
          value={`${settings.hideStoryFrom.length}`}
          onPress={() => go('/settings/hide-story')}
        />
        <SettingsRow
          title="Account privacy"
          icon="lock-closed-outline"
          onPress={() => go('/settings/privacy')}
        />
      </SettingsGroup>
      <SettingsNote text="A private account shows stories to approved followers only. Hide story from wins over close friends." />
      <View style={styles.spacer} />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  spacer: { height: 18 },
});
