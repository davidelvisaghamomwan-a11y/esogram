/**
 * Emails from Esogram — /settings/emails
 *
 * Deep link: esogram://settings/emails
 *
 * Security alerts, product updates and tips. Each switch is saved on the
 * account with PATCH /api/settings/emails.
 */
import { EMAIL_OPTIONS } from '@/lib/settingsData';
import { useSettingsStore } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';

export default function EmailSettingsScreen() {
  const settings = useSettingsStore();
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const { notice } = useNotice();

  return (
    <SettingsScreen title="Emails from Esogram">
      <SectionHeader title="Email notifications" />
      <SettingsGroup footer="Security alerts are strongly recommended. These choices follow your account on every device.">
        {EMAIL_OPTIONS.map((option) => (
          <SettingsToggleRow
            key={option.key}
            title={option.title}
            subtitle={option.body}
            icon={option.key === 'security' ? 'shield-checkmark-outline' : option.key === 'updates' ? 'megaphone-outline' : 'bulb-outline'}
            value={settings.emails[option.key]}
            onChange={(value) =>
              updateSetting('emails', { ...settings.emails, [option.key]: value })
            }
          />
        ))}
      </SettingsGroup>
      <SettingsNote
        text="Email summaries and how often they arrive are in Notifications."
        icon="notifications-outline"
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}
