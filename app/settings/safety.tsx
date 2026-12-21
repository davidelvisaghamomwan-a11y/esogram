/**
 * Sensitive content and messages — /settings/safety
 *
 * Deep links:
 *   esogram://settings/safety
 *   https://esogram.com/settings/safety
 *
 * Two choices that have no other screen: the sensitive content level and who
 * can send you a message. Lists such as Blocked, Hidden words and Tags live in
 * their own Settings rows. Both choices are saved on the account in D1.
 */
import { useEffect } from 'react';
import { SAFETY_AUDIENCES, SENSITIVE_LEVELS, audienceLabel } from '@/lib/mockSafety';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { useSafetyStore } from '@/store/safetyStore';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsPickerRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';

export default function SafetyCenterScreen() {
  useSettingsPalette();
  const { notice, show } = useNotice();
  const sensitiveContent = useSafetyStore((state) => state.sensitiveContent);
  const setSensitiveContent = useSafetyStore((state) => state.setSensitiveContent);
  const messagesFrom = useSafetyStore((state) => state.messagesFrom);
  const setMessagesFrom = useSafetyStore((state) => state.setMessagesFrom);
  const hydrate = useSafetyStore((state) => state.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <SettingsScreen title="Sensitive content and messages">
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

      <SectionHeader title="Who can message you" />
      <SettingsGroup footer="This choice applies to your whole account and is saved in the database.">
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
      </SettingsGroup>

      <SettingsNote
        text="Blocked and restricted lists, hidden words and tags each have their own rows in Settings."
        icon="lock-closed-outline"
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}
