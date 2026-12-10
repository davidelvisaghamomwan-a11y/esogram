/**
 * Safety Center — /settings/safety
 *
 * Deep links:
 *   instaclone://settings/safety
 *   https://instaclone.app/settings/safety
 *
 * Four jobs in one place:
 *   - open the blocked, restricted and muted lists;
 *   - hidden words and offensive comment filtering;
 *   - sensitive content control (Limit / Limit More);
 *   - who can tag, mention and message you.
 * Every change also sends PATCH /settings/safety (404 today: the choice still
 * stays on the device).
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SAFETY_AUDIENCES, SENSITIVE_LEVELS, audienceLabel } from '@/lib/mockSafety';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { useSettingsStore } from '@/store/settingsStore';
import { useProfileStore } from '@/store/profileStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useSafetyStore } from '@/store/safetyStore';
import { saveSafetySetting } from '@/lib/safetyApi';
import {
  SectionHeader,
  SettingsGroup,
  SettingsInlineButton,
  SettingsNote,
  SettingsPickerRow,
  SettingsRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export default function SafetyCenterScreen() {
  const palette = useSettingsPalette();
  const { notice, show } = useNotice();
  const blocked = useProfileStore((state) => state.blocked);
  const restricted = useSettingsStore((state) => state.restricted);
  const muted = useNotificationStore((state) => state.mutedUsers);
  const settings = useSettingsStore();
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const addKeyword = useSettingsStore((state) => state.addKeyword);
  const removeKeyword = useSettingsStore((state) => state.removeKeyword);
  const sensitiveContent = useSafetyStore((state) => state.sensitiveContent);
  const setSensitiveContent = useSafetyStore((state) => state.setSensitiveContent);
  const messagesFrom = useSafetyStore((state) => state.messagesFrom);
  const setMessagesFrom = useSafetyStore((state) => state.setMessagesFrom);

  const hydrate = useSafetyStore((state) => state.hydrate);
  const [word, setWord] = useState('');

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const addWord = () => {
    const clean = word.trim();
    if (!clean) return;
    if (settings.commentKeywords.includes(clean.toLowerCase())) {
      show(`"${clean}" is already hidden.`);
      return;
    }
    addKeyword(clean);
    setWord('');
    show(`"${clean}" is now hidden from comments.`);
  };

  return (
    <SettingsScreen title="Safety Center" subtitle="Keep your account safe">
      <SectionHeader title="People" />
      <SettingsGroup footer="Blocking is stronger than restricting. Muting only hides their content; they are not told.">
        <SettingsRow
          title="Blocked"
          subtitle="They cannot find you or message you"
          icon="ban-outline"
          value={`${blocked.length}`}
          onPress={() => go('/settings/blocked')}
        />
        <SettingsRow
          title="Restricted"
          subtitle="Their comments wait for your approval"
          icon="alert-circle-outline"
          value={`${restricted.length}`}
          onPress={() => go('/settings/restricted')}
        />
        <SettingsRow
          title="Muted"
          subtitle="Their posts and stories stay out of your feed"
          icon="notifications-off-outline"
          value={`${muted.length}`}
          onPress={() => go('/settings/muted')}
        />
      </SettingsGroup>

      <SectionHeader title="Hidden words" />
      <SettingsGroup footer="Comments with these words are hidden until you approve them. The person is not told.">
        <SettingsToggleRow
          title="Hide offensive comments"
          subtitle="Filter comments that look abusive"
          icon="eye-off-outline"
          value={settings.hideOffensiveComments}
          onChange={(value) => {
            updateSetting('hideOffensiveComments', value);
            void saveSafetySetting('hideOffensiveComments', value).catch(() => {});
            show(value ? 'Offensive comments are hidden.' : 'Offensive comments are shown again.');
          }}
        />
        {settings.commentKeywords.map((item) => (
          <View
            key={item}
            style={[styles.wordRow, { borderBottomColor: palette.border, backgroundColor: palette.row }]}>
            <Ionicons name="text-outline" size={16} color={palette.secondary} />
            <Text style={[styles.word, { color: palette.text }]} numberOfLines={1}>
              {item}
            </Text>
            <SettingsInlineButton
              label="Remove"
              destructive
              accessibilityLabel={`Remove hidden word ${item}`}
              onPress={() => removeKeyword(item)}
            />
          </View>
        ))}
        <View style={[styles.addRow, { borderBottomColor: palette.border, backgroundColor: palette.row }]}>
          <TextInput
            value={word}
            onChangeText={setWord}
            placeholder="Add a word or phrase"
            placeholderTextColor={palette.secondary}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={40}
            accessibilityLabel="Add a hidden word"
            onSubmitEditing={addWord}
            style={[
              styles.input,
              { color: palette.text, backgroundColor: palette.input, borderColor: palette.border },
            ]}
          />
          <SettingsInlineButton label="Add" accessibilityLabel="Add hidden word" onPress={addWord} />
        </View>
      </SettingsGroup>

      <SectionHeader title="Sensitive content control" />
      <SettingsGroup footer={SENSITIVE_LEVELS.find((item) => item.value === sensitiveContent)?.detail}>
        <SettingsPickerRow
          title="Sensitive content"
          icon="shield-half-outline"
          value={sensitiveContent}
          valueLabel={SENSITIVE_LEVELS.find((item) => item.value === sensitiveContent)?.label}
          options={SENSITIVE_LEVELS.map((item) => ({ value: item.value, label: item.label }))}
          onChange={(value) => {
            setSensitiveContent(value === 'limit_more' ? 'limit_more' : 'limit');
            show('Sensitive content setting saved.');
          }}
          sheetTitle="Sensitive content control"
        />
      </SettingsGroup>

      <SectionHeader title="Who can interact with you" />
      <SettingsGroup footer="These choices apply to your public posts. A private account still needs follow requests.">
        <SettingsPickerRow
          title="Who can tag you"
          icon="pricetag-outline"
          value={settings.tagsFrom}
          valueLabel={audienceLabel(settings.tagsFrom)}
          options={SAFETY_AUDIENCES}
          onChange={(value) => {
            updateSetting('tagsFrom', value as typeof settings.tagsFrom);
            void saveSafetySetting('tagsFrom', value as (typeof SAFETY_AUDIENCES)[number]['value']).catch(() => {});
          }}
          sheetTitle="Who can tag you"
        />
        <SettingsPickerRow
          title="Who can mention you"
          icon="at-outline"
          value={settings.mentionsFrom}
          valueLabel={audienceLabel(settings.mentionsFrom)}
          options={SAFETY_AUDIENCES}
          onChange={(value) => {
            updateSetting('mentionsFrom', value as typeof settings.mentionsFrom);
            void saveSafetySetting('mentionsFrom', value as (typeof SAFETY_AUDIENCES)[number]['value']).catch(() => {});
          }}
          sheetTitle="Who can mention you"
        />
        <SettingsPickerRow
          title="Who can message you"
          icon="chatbubble-ellipses-outline"
          value={messagesFrom}
          valueLabel={audienceLabel(messagesFrom)}
          options={SAFETY_AUDIENCES}
          onChange={(value) => {
            setMessagesFrom(value === 'followers' ? 'followers' : value === 'off' ? 'off' : 'everyone');
            show(`Messages: ${audienceLabel(value === 'followers' ? 'followers' : value === 'off' ? 'off' : 'everyone')}.`);
          }}
          sheetTitle="Who can message you"
        />
        <SettingsToggleRow
          title="Review tags manually"
          subtitle="Approve each tag before it shows on your profile"
          icon="checkmark-circle-outline"
          value={settings.manualTagReview}
          onChange={(value) => updateSetting('manualTagReview', value)}
        />
      </SettingsGroup>

      <SectionHeader title="Something is wrong" />
      <SettingsGroup>
        <SettingsRow
          title="Report a post or account"
          subtitle="Open the item, tap the three dots, then Report"
          icon="flag-outline"
          onPress={() => go('/settings/help')}
        />
        <SettingsRow
          title="Account status"
          subtitle="Removed content and appeals"
          icon="alert-circle-outline"
          onPress={() => go('/settings/account-status')}
        />
        <SettingsRow
          title="Community Guidelines"
          subtitle="What is allowed on Esogram"
          icon="people-outline"
          onPress={() => go('/settings/help')}
        />
      </SettingsGroup>
      <SettingsNote
        text="Blocked and restricted people are not told. Only you can see these lists."
        icon="lock-closed-outline"
      />
      <Pressable onPress={() => setWord('')} accessible={false} style={styles.spacer} />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  wordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  word: { flex: 1, fontSize: 15 },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    minHeight: 40,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 15,
  },
  spacer: { height: 24 },
});
