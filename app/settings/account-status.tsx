/**
 * Account status — /settings/account-status
 *
 * Deep link: instaclone://settings/account-status
 *
 * Shows the standing checks, what to do if one fails, and a way to ask for a
 * review (the Help report form).
 */
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { ACCOUNT_STATUS_CHECKS } from '@/lib/settingsData';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export default function AccountStatusScreen() {
  const palette = useSettingsPalette();
  const { notice, show } = useNotice();

  return (
    <SettingsScreen title="Account status">
      <SectionHeader title="Your standing" />
      <SettingsGroup footer="Checks run when you open this screen. They do not change your account.">
        {ACCOUNT_STATUS_CHECKS.map((check) => (
          <View
            key={check.id}
            style={[styles.check, { borderBottomColor: palette.border }]}>
            <Ionicons name="checkmark-circle" size={26} color="#1DB954" />
            <View style={styles.checkBody}>
              <Text style={[styles.checkTitle, { color: palette.text }]}>{check.title}</Text>
              <Text style={[styles.checkBodyText, { color: palette.secondary }]}>{check.body}</Text>
            </View>
          </View>
        ))}
      </SettingsGroup>

      <SectionHeader title="What you can do" />
      <SettingsGroup>
        <SettingsRow
          title="Ask for a review"
          subtitle="If you think a decision is wrong, tell the safety team."
          icon="mail-outline"
          onPress={() => go('/settings/help')}
        />
        <SettingsRow
          title="Community guidelines"
          icon="document-text-outline"
          onPress={() =>
            void Linking.openURL('https://instaclone.app/guidelines').catch(() =>
              show('Could not open that page.')
            )
          }
        />
        <SettingsRow
          title="Account type"
          subtitle="Some tools depend on the account type."
          icon="briefcase-outline"
          onPress={() => go('/settings/account-type')}
        />
        <SettingsRow
          title="Login activity"
          subtitle="Look for devices you do not know."
          icon="phone-portrait-outline"
          onPress={() => go('/settings/security')}
        />
      </SettingsGroup>
      <SettingsNote text="A green check means no action is needed. A restriction would show here with its end date." icon="shield-checkmark-outline" />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  check: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'flex-start',
  },
  checkBody: { flex: 1, gap: 3 },
  checkTitle: { fontSize: 16, fontWeight: '600' },
  checkBodyText: { fontSize: 13, lineHeight: 18 },
});
