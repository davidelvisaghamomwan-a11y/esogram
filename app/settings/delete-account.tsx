/**
 * Delete account — /settings/delete-account
 *
 * Deep link: instaclone://settings/delete-account
 *
 * Two paths:
 *   - Deactivate: the profile is hidden, the rows stay, you can log back in.
 *   - Delete permanently: DELETE /api/users/me, every local key is cleared and
 *     the app replaces the screen with /login.
 *
 * Both need a reason and the password, and both ask twice. The second alert for
 * Delete says the action cannot be undone.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { DELETE_ACCOUNT_REASONS } from '@/lib/settingsData';
import { deactivateAccount, deleteAccount } from '@/lib/settingsApi';
import { clearSecureTokens } from '@/lib/secureTokens';
import { useAccountStore } from '@/store/accountStore';
import { signOut } from '@/lib/api';
import { SESSION_STORAGE_KEY } from '@/lib/session';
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

type Mode = 'deactivate' | 'delete';

const MODES: { value: Mode; title: string; body: string; icon: 'pause-circle-outline' | 'trash-outline' }[] = [
  {
    value: 'deactivate',
    title: 'Deactivate temporarily',
    body: 'Your profile and posts are hidden. Log in again to come back.',
    icon: 'pause-circle-outline',
  },
  {
    value: 'delete',
    title: 'Delete permanently',
    body: 'Your account, posts and messages are removed. This cannot be undone.',
    icon: 'trash-outline',
  },
];

const REASONS = DELETE_ACCOUNT_REASONS.map((reason) => ({ value: reason, label: reason }));

export default function DeleteAccountScreen() {
  const palette = useSettingsPalette();
  const { notice, show } = useNotice();
  const [mode, setMode] = useState<Mode>('deactivate');
  const [reason, setReason] = useState(DELETE_ACCOUNT_REASONS[0]);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const finish = async (which: Mode) => {
    setBusy(true);
    if (which === 'delete') {
      await deleteAccount(password, reason);
      // Every account token is in the keychain, so wipe them by name first.
      await useAccountStore.getState().clearAll();
      await clearSecureTokens();
      await AsyncStorage.clear().catch(() => {});
      await signOut().catch(() => {});
      goReplace('/login');
      return;
    }
    await deactivateAccount(password, reason);
    await useAccountStore.getState().clearAll();
    await AsyncStorage.removeItem(SESSION_STORAGE_KEY).catch(() => {});
    await clearSecureTokens();
    await signOut().catch(() => {});
    goReplace('/login');
  };

  const ask = async () => {
    if (!password) {
      show('Enter your password to continue.');
      return;
    }
    const deleting = mode === 'delete';
    const first = await confirm({
      title: deleting ? 'Delete this account?' : 'Deactivate this account?',
      message: deleting
        ? 'All posts, comments and messages will be removed.'
        : 'Your profile will be hidden until you log in again.',
      confirmLabel: deleting ? 'Continue' : 'Deactivate',
      destructive: true,
    });
    if (!first) return;
    if (deleting) {
      const second = await confirm({
        title: 'Last warning',
        message: 'This action cannot be undone.',
        confirmLabel: 'Delete forever',
        cancelLabel: 'Keep my account',
        destructive: true,
      });
      if (!second) return;
    }
    void finish(mode);
  };

  return (
    <SettingsScreen title="Delete account">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.warning, { backgroundColor: palette.row, borderColor: palette.border }]}>
          <Ionicons name="warning-outline" size={22} color={palette.danger} />
          <Text style={[styles.warningText, { color: palette.text }]}>
            Read both choices before you continue. Deactivation can be undone; deletion cannot.
          </Text>
        </View>

        <SectionHeader title="What do you want to do?" />
        <SettingsGroup>
          {MODES.map((item) => {
            const selected = mode === item.value;
            return (
              <Pressable
                key={item.value}
                onPress={() => setMode(item.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={item.title}
                style={({ pressed }) => [
                  styles.mode,
                  {
                    backgroundColor: pressed ? palette.pressed : palette.row,
                    borderBottomColor: palette.border,
                  },
                ]}>
                <Ionicons
                  name={item.icon}
                  size={24}
                  color={item.value === 'delete' ? palette.danger : palette.text}
                />
                <View style={styles.modeBody}>
                  <Text
                    style={[
                      styles.modeTitle,
                      { color: item.value === 'delete' ? palette.danger : palette.text },
                    ]}>
                    {item.title}
                  </Text>
                  <Text style={[styles.modeBodyText, { color: palette.secondary }]}>{item.body}</Text>
                </View>
                <Ionicons
                  name={selected ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={selected ? palette.accent : palette.border}
                />
              </Pressable>
            );
          })}
        </SettingsGroup>

        <SectionHeader title="Why are you leaving?" />
        <SettingsGroup>
          <SettingsPickerRow
            title="Reason"
            icon="help-circle-outline"
            value={reason}
            options={REASONS}
            onChange={setReason}
            sheetTitle="Why are you leaving?"
          />
        </SettingsGroup>

        <SectionHeader title="Confirm with your password" />
        <SettingsGroup>
          <View style={styles.passwordBlock}>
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
              label={
                busy
                  ? 'Please wait…'
                  : mode === 'delete'
                    ? 'Delete my account'
                    : 'Deactivate my account'
              }
              variant="danger"
              disabled={busy || !password}
              onPress={() => void ask()}
            />
            <SettingsButton
              label="Cancel"
              variant="secondary"
              onPress={() => go('/settings')}
            />
          </View>
        </SettingsGroup>

        <SettingsNote
          text="Deleting removes the account from the Worker (DELETE /api/users/me). The local store is cleared too."
          icon="information-circle-outline"
        />
      </KeyboardAvoidingView>
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  warning: {
    flexDirection: 'row',
    gap: 10,
    margin: 16,
    padding: 14,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'flex-start',
  },
  warningText: { flex: 1, fontSize: 13, lineHeight: 19 },
  mode: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'flex-start',
  },
  modeBody: { flex: 1, gap: 3 },
  modeTitle: { fontSize: 16, fontWeight: '600' },
  modeBodyText: { fontSize: 13, lineHeight: 18 },
  passwordBlock: { padding: 16, gap: 10 },
  input: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 16,
  },
});
