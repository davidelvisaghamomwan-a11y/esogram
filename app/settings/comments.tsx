/**
 * Comment settings — /settings/comments
 *
 * Deep link: esogram://settings/comments
 *
 * Who can comment, the offensive-word filter and the manual keyword list.
 * Keywords save one by one through PATCH /api/settings/commentKeywords.
 */
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useSettingsPalette } from '@/lib/settingsTheme';
import { useSettingsStore, type Audience } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsInlineButton,
  SettingsNote,
  SettingsPickerRow,
  SettingsRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

const AUDIENCE_OPTIONS: { value: Audience; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'followers', label: 'People you follow' },
  { value: 'off', label: 'Off' },
];

export default function CommentSettingsScreen() {
  const palette = useSettingsPalette();
  const settings = useSettingsStore();
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const addKeyword = useSettingsStore((state) => state.addKeyword);
  const removeKeyword = useSettingsStore((state) => state.removeKeyword);
  const { notice, show } = useNotice();
  const [adding, setAdding] = useState(false);
  const [word, setWord] = useState('');

  const saveWord = () => {
    const clean = word.trim().toLowerCase();
    if (!clean) return;
    if (settings.commentKeywords.includes(clean)) {
      show('That word is already on the list.');
      return;
    }
    addKeyword(clean);
    setWord('');
    setAdding(false);
    show(`“${clean}” will be hidden from comments.`);
  };

  return (
    <SettingsScreen title="Comments">
      <SectionHeader title="Who can comment" />
      <SettingsGroup footer="When comments are off, no one can comment on your posts. You can still delete a comment at any time.">
        <SettingsPickerRow
          title="Allow comments from"
          icon="chatbubble-outline"
          value={settings.commentsFrom}
          options={AUDIENCE_OPTIONS}
          onChange={(value) => updateSetting('commentsFrom', value as Audience)}
        />
        <SettingsToggleRow
          title="Hide offensive comments"
          subtitle="Filter comments that may be offensive or spam."
          icon="shield-outline"
          value={settings.hideOffensiveComments}
          onChange={(value) => updateSetting('hideOffensiveComments', value)}
        />
      </SettingsGroup>

      <SectionHeader title="Manual filter" />
      <SettingsGroup footer="Comments with these words are hidden. The author is not told.">
        {settings.commentKeywords.length === 0 ? (
          <SettingsRow title="No words yet" subtitle="Add a word or phrase to hide it." showChevron={false} />
        ) : (
          settings.commentKeywords.map((keyword) => (
            <SettingsRow
              key={keyword}
              title={keyword}
              icon="text-outline"
              showChevron={false}
              right={
                <SettingsInlineButton
                  label="Remove"
                  destructive
                  onPress={() => removeKeyword(keyword)}
                  accessibilityLabel={`Remove ${keyword}`}
                />
              }
            />
          ))
        )}
        <SettingsRow
          title="Add a word or phrase"
          icon="add-circle-outline"
          onPress={() => setAdding(true)}
        />
      </SettingsGroup>

      <SectionHeader title="More controls" />
      <SettingsGroup>
        <SettingsRow
          title="Blocked accounts"
          subtitle="They cannot comment on your posts."
          icon="ban-outline"
          onPress={() => go('/settings/blocked')}
        />
        <SettingsRow
          title="Restricted accounts"
          icon="alert-circle-outline"
          onPress={() => go('/settings/restricted')}
        />
        <SettingsRow
          title="Commenting restrictions & appeals"
          subtitle="View a temporary comment restriction and appeal it"
          icon="shield-checkmark-outline"
          onPress={() => go('/settings/comment-appeal')}
        />
      </SettingsGroup>
      <SettingsNote text="You can turn off comments on one post from the post's ... menu without changing this setting." />

      <Sheet visible={adding} onClose={() => setAdding(false)} title="Add a hidden word">
        <Text style={[styles.label, { color: palette.secondary }]}>Word or phrase</Text>
        <TextInput
          value={word}
          onChangeText={setWord}
          placeholder="e.g. free followers"
          placeholderTextColor={palette.secondary}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          accessibilityLabel="Word or phrase"
          style={[
            styles.input,
            { color: palette.text, backgroundColor: palette.input, borderColor: palette.border },
          ]}
          onSubmitEditing={saveWord}
        />
        <View style={styles.actions}>
          <SettingsButton label="Add word" onPress={saveWord} />
        </View>
      </Sheet>

      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  input: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 16,
    marginTop: 8,
  },
  actions: { paddingTop: 14 },
});
