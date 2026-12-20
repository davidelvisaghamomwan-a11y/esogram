/**
 * Security — /settings/security
 *
 * Deep link: esogram://settings/security
 *
 * Password change, two-factor setup, login activity with per-device
 * logout, saved login info, biometric login and the email list.
 *
 * The 2FA key goes to expo-secure-store, never AsyncStorage (web falls back).
 * Biometrics use expo-local-authentication; Expo Go on Android has no hardware
 * key, so the switch explains that instead of turning on.
 */
import { Ionicons } from '@expo/vector-icons';
import * as LocalAuthentication from 'expo-local-authentication';
import { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { useSettingsPalette } from '@/lib/settingsTheme';
import {
  EMAIL_OPTIONS,
  type SettingsDevice,
} from '@/lib/settingsData';
import { changePassword } from '@/lib/settingsApi';
import { clearPassword } from '@/lib/passwordVault';
import { deleteSecureToken, setSecureToken } from '@/lib/secureTokens';
import { useAccountStore } from '@/store/accountStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsInlineButton,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

export default function SecurityScreen() {
  const palette = useSettingsPalette();
  const activeId = useAccountStore((state) => state.activeId);
  const settings = useSettingsStore();
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const removeDevice = useSettingsStore((state) => state.removeDevice);
  const logoutOtherDevices = useSettingsStore((state) => state.logoutOtherDevices);
  const { notice, show } = useNotice();

  const [showPassword, setShowPassword] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const savePassword = async () => {
    setPasswordError('');
    if (!current) {
      setPasswordError('Enter your current password.');
      return;
    }
    if (next.length < 8) {
      setPasswordError('The new password needs at least 8 characters.');
      return;
    }
    if (next === current) {
      setPasswordError('The new password must be different.');
      return;
    }
    if (next !== confirmPassword) {
      setPasswordError('The two new passwords do not match.');
      return;
    }
    setSavingPassword(true);
    const result = await changePassword(current, next);
    setSavingPassword(false);
    if (!result.ok) {
      setPasswordError(result.message);
      return;
    }
    await clearPassword(activeId);
    setCurrent('');
    setNext('');
    setConfirmPassword('');
    setShowPassword(false);
    updateSetting('lastPasswordChange', new Date().toISOString());
    show('Password changed.');
  };

  const toggleBiometric = async (value: boolean) => {
    if (!value) {
      updateSetting('biometric', false);
      await deleteSecureToken('savedLoginToken');
      return;
    }
    if (Platform.OS === 'web') {
      show('Biometric login needs a phone with Face ID or a fingerprint.');
      return;
    }
    try {
      const hardware = await LocalAuthentication.hasHardwareAsync();
      const enrolled = hardware ? await LocalAuthentication.isEnrolledAsync() : false;
      if (!hardware || !enrolled) {
        show('Set up Face ID or a fingerprint in the phone settings first.');
        return;
      }
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Turn on biometric login',
        cancelLabel: 'Cancel',
      });
      if (!result.success) {
        show('Biometric check was cancelled.');
        return;
      }
      await setSecureToken('savedLoginToken', `biometric-${Date.now()}`);
      updateSetting('biometric', true);
      show('Biometric login is on');
    } catch {
      show('This device cannot use biometric login.');
    }
  };

  const toggleSavedLogin = async (value: boolean) => {
    if (value) {
      await setSecureToken('savedLoginToken', `saved-${Date.now()}`);
      updateSetting('savedLogin', true);
      show('Login info saved for this device');
    } else {
      await deleteSecureToken('savedLoginToken');
      updateSetting('savedLogin', false);
      show('Saved login info removed');
    }
  };

  const deviceIcon = (device: SettingsDevice) =>
    device.platform === 'laptop' ? 'laptop-outline' : device.platform === 'tablet' ? 'tablet-portrait-outline' : 'phone-portrait-outline';

  const askLogOutDevice = async (device: SettingsDevice) => {
    const ok = await confirm({
      title: 'Log out this device?',
      message: `${device.name} will need to log in again.`,
      confirmLabel: 'Log out',
      destructive: true,
    });
    if (!ok) return;
    removeDevice(device.id);
    show(`${device.name} logged out`);
  };

  const askLogOutOthers = async () => {
    const ok = await confirm({
      title: 'Log out other devices?',
      message: 'Only this device stays signed in.',
      confirmLabel: 'Log out',
      destructive: true,
    });
    if (!ok) return;
    logoutOtherDevices();
    show('All other devices logged out');
  };

  return (
    <SettingsScreen title="Security">
      {/* Each step below has its own screen and its own deep link:
            esogram://settings/account/password
            esogram://settings/security/2fa
            esogram://settings/security/login-activity */}
      <SectionHeader title="Security shortcuts" />
      <SettingsGroup footer="Change your password, two-factor authentication and login activity here.">
        <SettingsRow
          title="Change password"
          subtitle={`Last changed ${new Date(settings.lastPasswordChange).toLocaleDateString()}`}
          icon="key-outline"
          onPress={() => go('/settings/account/password')}
        />
        <SettingsRow
          title="Two-factor authentication"
          subtitle="View or change your account protection"
          icon="shield-checkmark-outline"
          onPress={() => go('/settings/security/2fa')}
        />
        <SettingsRow
          title="Login activity"
          subtitle="Where this account is signed in"
          icon="phone-portrait-outline"
          value={`${settings.devices.length}`}
          onPress={() => go('/settings/security/login-activity')}
        />
      </SettingsGroup>

      <SectionHeader title="Password" />
      <SettingsGroup footer="Use at least 8 characters. A password manager makes a long, unique password easy.">
        {showPassword ? (
          <View style={styles.form}>
            {[
              { label: 'Current password', value: current, set: setCurrent },
              { label: 'New password', value: next, set: setNext },
              { label: 'Confirm new password', value: confirmPassword, set: setConfirmPassword },
            ].map((field) => (
              <View key={field.label} style={styles.field}>
                <Text style={[styles.fieldLabel, { color: palette.secondary }]}>{field.label}</Text>
                <TextInput
                  value={field.value}
                  onChangeText={(value) => {
                    field.set(value);
                    setPasswordError('');
                  }}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="••••••••"
                  placeholderTextColor={palette.secondary}
                  accessibilityLabel={field.label}
                  style={[
                    styles.input,
                    {
                      color: palette.text,
                      backgroundColor: palette.input,
                      borderColor: passwordError ? palette.danger : palette.border,
                    },
                  ]}
                />
              </View>
            ))}
            {passwordError ? (
              <Text style={[styles.error, { color: palette.danger }]}>{passwordError}</Text>
            ) : null}
            <View style={styles.formActions}>
              <SettingsButton
                label={savingPassword ? 'Saving…' : 'Change password'}
                onPress={savePassword}
                disabled={savingPassword}
              />
              <SettingsButton label="Cancel" variant="secondary" onPress={() => setShowPassword(false)} />
            </View>
          </View>
        ) : (
          <SettingsRow
            title="Change password"
            subtitle={`Last changed ${new Date(settings.lastPasswordChange).toLocaleDateString()}`}
            icon="key-outline"
            onPress={() => setShowPassword(true)}
          />
        )}
      </SettingsGroup>

      <SectionHeader title="Login activity" />
      <SettingsGroup footer="If you see a device you do not know, log it out and change your password.">
        {settings.devices.map((device) => (
          <SettingsRow
            key={device.id}
            title={device.name}
            subtitle={`${device.meta} · ${device.location} · ${device.lastActive}`}
            icon={deviceIcon(device)}
            value={device.current ? 'This device' : undefined}
            showChevron={false}
            right={
              device.current ? (
                <Ionicons name="checkmark-circle" size={20} color={palette.accent} />
              ) : (
                <SettingsInlineButton
                  label="Log out"
                  destructive
                  onPress={() => void askLogOutDevice(device)}
                  accessibilityLabel={`Log out ${device.name}`}
                />
              )
            }
          />
        ))}
        {settings.devices.length > 1 ? (
          <SettingsRow
            title="Log out of all other devices"
            icon="log-out-outline"
            destructive
            onPress={() => void askLogOutOthers()}
          />
        ) : null}
      </SettingsGroup>

      <SectionHeader title="Login and biometrics" />
      <SettingsGroup>
        <SettingsToggleRow
          title="Saved login info"
          subtitle="Keep the login on this device (secure store)."
          icon="save-outline"
          value={settings.savedLogin}
          onChange={toggleSavedLogin}
        />
        <SettingsToggleRow
          title="Biometric login"
          subtitle="Face ID or fingerprint instead of the password."
          icon="finger-print-outline"
          value={settings.biometric}
          onChange={toggleBiometric}
        />
      </SettingsGroup>

      <SectionHeader title="Emails from Esogram" />
      <SettingsGroup footer="Security alerts are strongly recommended. You can change each email type here.">
        {EMAIL_OPTIONS.map((option) => (
          <SettingsToggleRow
            key={option.key}
            title={option.title}
            subtitle={option.body}
            value={settings.emails[option.key]}
            onChange={(value) => updateSetting('emails', { ...settings.emails, [option.key]: value })}
          />
        ))}
      </SettingsGroup>
      <SettingsNote text="Manage your authenticator and recovery codes in two-factor settings." icon="lock-closed-outline" />

      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  form: { padding: 16, gap: 12 },
  field: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  input: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  error: { fontSize: 12 },
  formActions: { gap: 8, marginTop: 2 },
  qrWrap: { alignItems: 'center', paddingVertical: 12, gap: 8 },
  qr: { width: 142, height: 142, flexDirection: 'row', flexWrap: 'wrap', padding: 4, backgroundColor: '#FFFFFF' },
  qrHint: { fontSize: 11, textAlign: 'center' },
  secret: { fontSize: 15, fontWeight: '700', letterSpacing: 1.5 },
  codeWrap: { paddingTop: 6, gap: 8 },
  codeInput: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 18,
    letterSpacing: 4,
    textAlign: 'center',
  },
  sheetBody: { fontSize: 13, lineHeight: 18, paddingVertical: 8 },
});
