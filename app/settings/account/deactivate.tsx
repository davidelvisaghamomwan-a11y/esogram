/**
 * Deactivate account — /settings/account/deactivate
 *
 * Deep link: instaclone://settings/account/deactivate
 *
 * Deactivation hides the profile, posts and stories but keeps every row. Login
 * again and the account comes back. It is the softer choice on the Delete
 * screen, which stays destructive and permanent.
 *
 * Steps, as the brief lists: reason, password, Deactivate. The account leaves
 * this device's list (and its token is deleted), then the app replaces the
 * screen with /login.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { DEACTIVATE_REASONS } from '@/lib/mockAccount';
import { deactivateAccount } from '@/lib/settingsApi';
import { useAccountStore } from '@/store/accountStore';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsNote,
  SettingsPickerRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go, goReplace } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

export default function DeactivateAccountScreen() {
  const palette = useSettingsPalette();
  const account = useAccountStore((state) => state.accounts.find((item) => item.id === state.activeId));
  const deactivateActive = useAccountStore((state) => state.deactivateActive);
  const { notice, show } = useNotice();
  const [reason, setReason] = useState(DEACTIVATE_REASONS[0]);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!password) {
      show('Enter your password to continue.');
      return;
    }
    setBusy(true);
    await deactivateAccount(password, reason);
    await deactivateActive();
    setBusy(false);
    show('Account deactivated. Log in again to come back.');
    setTimeout(() => goReplace('/login'), 600);
  };

  const ask = async () => {
    const ok = await confirm({
      title: 'Deactivate this account?',
      message: 'Your profile, posts and stories are hidden. Log in again to restore them.',
      confirmLabel: 'Deactivate',
      destructive: true,
    });
    if (!ok) return;
    void run();
  };

  return (
    <SettingsScreen title="Deactivate account">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.banner, { backgroundColor: palette.row, borderColor: palette.border }]}>
          <Ionicons name="pause-circle-outline" size={22} color={palette.accent} />
          <Text style={[styles.bannerText, { color: palette.text }]}>
            Deactivation is temporary. Nothing is deleted. Delete account is the permanent choice.
          </Text>
        </View>

        <SectionHeader title="Why are you leaving?" />
        <SettingsGroup>
          <SettingsPickerRow
            title="Reason"
            subtitle="Only you and Instagram see this."
            icon="help-circle-outline"
            value={reason}
            options={DEACTIVATE_REASONS.map((item) => ({ value: item, label: item }))}
            onChange={setReason}
            sheetTitle="Why are you leaving?"
          />
        </SettingsGroup>

        <SectionHeader title="Confirm with your password" />
        <SettingsGroup>
          <View style={styles.block}>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              placeholderTextColor={palette.secondary}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Password"
              style={[
                styles.input,
                { color: palette.text, backgroundColor: palette.input, borderColor: palette.border },
              ]}
            />
            <SettingsButton
              label={busy ? 'Please wait…' : 'Deactivate my account'}
              variant="danger"
              disabled={busy || !password}
              onPress={() => void ask()}
            />
            <SettingsButton label="Cancel" variant="secondary" onPress={() => go('/settings/account')} />
          </View>
        </SettingsGroup>

        <SettingsNote
          text={`Deactivating @${account?.username ?? 'this account'} removes it from this device. Log in with the same details to return.`}
          icon="information-circle-outline"
        />
      </KeyboardAvoidingView>
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: 10,
    margin: 16,
    padding: 14,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'flex-start',
  },
  bannerText: { flex: 1, fontSize: 13, lineHeight: 19 },
  block: { padding: 16, gap: 10 },
  input: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 16,
  },
});
