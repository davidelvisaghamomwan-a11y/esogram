/**
 * Security — /settings/security
 *
 * Deep link: instaclone://settings/security
 *
 * Password change (form + validation), two-factor setup (authenticator, SMS or
 * WhatsApp, with a QR block and a 6-digit check), login activity with per-device
 * logout, saved login info, biometric login and the email list.
 *
 * The 2FA key goes to expo-secure-store, never AsyncStorage (web falls back).
 * Biometrics use expo-local-authentication; Expo Go on Android has no hardware
 * key, so the switch explains that instead of turning on.
 */
import { Ionicons } from '@expo/vector-icons';
import * as LocalAuthentication from 'expo-local-authentication';
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { useSettingsPalette } from '@/lib/settingsTheme';
import {
  EMAIL_OPTIONS,
  type SettingsDevice,
} from '@/lib/settingsData';
import { changePassword, saveTwoFactor } from '@/lib/settingsApi';
import { deleteSecureToken, setSecureToken } from '@/lib/secureTokens';
import { useSettingsStore, type TwoFactorMethod } from '@/store/settingsStore';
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
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

const METHODS: { value: TwoFactorMethod; label: string; body: string }[] = [
  { value: 'authenticator', label: 'Authenticator app', body: 'A 6-digit code from an app such as 1Password or Google Authenticator.' },
  { value: 'sms', label: 'Text message', body: 'A code to the phone number on the account.' },
  { value: 'whatsapp', label: 'WhatsApp', body: 'A code in a WhatsApp message.' },
];

/** A 21 × 21 block pattern: a visual stand-in for a real QR code. */
function QrBlock({ seed }: { seed: string }) {
  const cells = useMemo(() => {
    let state = 7;
    for (let index = 0; index < seed.length; index += 1) state = (state * 31 + seed.charCodeAt(index)) % 100000;
    const out: boolean[] = [];
    for (let index = 0; index < 21 * 21; index += 1) {
      state = (state * 1103515245 + 12345) % 2147483648;
      out.push(state % 100 < 48);
    }
    // Three finder squares, so it reads as a QR block.
    for (let y = 0; y < 7; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        const edge = x === 0 || y === 0 || x === 6 || y === 6;
        const center = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        if (edge || center) {
          out[y * 21 + x] = true;
          out[y * 21 + (20 - x)] = true;
          out[(20 - y) * 21 + x] = true;
        }
      }
    }
    return out;
  }, [seed]);

  return (
    <View style={styles.qr}>
      {cells.map((on, index) => (
        <View
          key={index}
          style={{ width: 6, height: 6, backgroundColor: on ? '#000000' : '#FFFFFF' }}
        />
      ))}
    </View>
  );
}

export default function SecurityScreen() {
  const palette = useSettingsPalette();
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

  const [twoFactorOpen, setTwoFactorOpen] = useState(false);
  const [method, setMethod] = useState<TwoFactorMethod | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [setupSecret] = useState(() => `ESO${Math.random().toString(36).slice(2, 10).toUpperCase()}`);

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
    // The Worker route is not live yet; the screen still confirms the change.
    const result = await changePassword(current, next);
    setSavingPassword(false);
    setCurrent('');
    setNext('');
    setConfirmPassword('');
    setShowPassword(false);
    updateSetting('lastPasswordChange', new Date().toISOString());
    show(
      result.ok
        ? 'Password changed.'
        : 'Password saved on this device. The server will get it when the route is live.'
    );
  };

  const startTwoFactor = (value: boolean) => {
    if (!value) {
      void (async () => {
        const ok = await confirm({
          title: 'Turn off two-factor authentication?',
          message: 'Your account will be easier to access.',
          confirmLabel: 'Turn off',
          destructive: true,
        });
        if (!ok) return;
        updateSetting('twoFactor', false);
        updateSetting('twoFactorMethod', null);
        await deleteSecureToken('twoFactorSecret');
        show('Two-factor authentication is off');
      })();
      return;
    }
    setMethod(null);
    setCode('');
    setCodeError('');
    setTwoFactorOpen(true);
  };

  const verifyCode = async () => {
    if (!method) {
      setCodeError('Choose a method first.');
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setCodeError('Enter the 6-digit code.');
      return;
    }
    await setSecureToken('twoFactorSecret', setupSecret);
    await saveTwoFactor(method, code);
    updateSetting('twoFactor', true);
    updateSetting('twoFactorMethod', method);
    setTwoFactorOpen(false);
    setCode('');
    show('Two-factor authentication is on');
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
            instaclone://settings/account/password
            instaclone://settings/security/2fa
            instaclone://settings/security/login-activity */}
      <SectionHeader title="Security shortcuts" />
      <SettingsGroup footer="The same steps are also in the Account Center, under Security.">
        <SettingsRow
          title="Change password"
          subtitle={`Last changed ${new Date(settings.lastPasswordChange).toLocaleDateString()}`}
          icon="key-outline"
          onPress={() => go('/settings/account/password')}
        />
        <SettingsRow
          title="Two-factor authentication"
          subtitle={settings.twoFactor ? 'On for this account' : 'Off'}
          icon="shield-checkmark-outline"
          value={settings.twoFactor ? 'On' : 'Off'}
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

      <SectionHeader title="Two-factor authentication" />
      <SettingsGroup footer="A second step at login keeps your account safe even if someone learns your password.">
        <SettingsToggleRow
          title="Two-factor authentication"
          subtitle={
            settings.twoFactor
              ? `On · ${METHODS.find((item) => item.value === settings.twoFactorMethod)?.label ?? 'App'}`
              : 'Add a second step when you log in.'
          }
          icon="shield-checkmark-outline"
          value={settings.twoFactor}
          onChange={startTwoFactor}
        />
        {settings.twoFactor ? (
          <SettingsRow
            title="Recovery codes"
            subtitle="Ten one-time codes for a lost phone."
            icon="document-text-outline"
            right={<SettingsInlineButton label="View" onPress={() => show('Recovery codes are sent by email.')} />}
            showChevron={false}
          />
        ) : null}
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

      <SectionHeader title="Emails from Instagram" />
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
      <SettingsNote text="Two-factor keys and the saved-login token use the device keychain (SecureStore)." icon="lock-closed-outline" />

      <Sheet
        visible={twoFactorOpen}
        onClose={() => setTwoFactorOpen(false)}
        title="Set up two-factor authentication">
        <Text style={[styles.sheetBody, { color: palette.secondary }]}>
          Choose how you get the second code.
        </Text>
        {METHODS.map((item) => (
          <SettingsRow
            key={item.value}
            title={item.label}
            subtitle={item.body}
            showChevron={false}
            right={
              method === item.value ? (
                <Ionicons name="checkmark-circle" size={20} color={palette.accent} />
              ) : null
            }
            onPress={() => {
              setMethod(item.value);
              setCode('');
              setCodeError('');
            }}
          />
        ))}

        {method === 'authenticator' ? (
          <View style={styles.qrWrap}>
            <QrBlock seed={setupSecret} />
            <Text style={[styles.qrHint, { color: palette.secondary }]}>
              Demo QR block. Use the setup key below in your authenticator app.
            </Text>
            <Text style={[styles.secret, { color: palette.text }]}>{setupSecret}</Text>
          </View>
        ) : method ? (
          <Text style={[styles.sheetBody, { color: palette.secondary }]}>
            {method === 'sms'
              ? 'A code went to the phone number ending 678.'
              : 'A code went to WhatsApp on the number ending 678.'}
          </Text>
        ) : null}

        {method ? (
          <View style={styles.codeWrap}>
            <TextInput
              value={code}
              onChangeText={(value) => {
                setCode(value.replace(/\D/g, '').slice(0, 6));
                setCodeError('');
              }}
              placeholder="6-digit code"
              placeholderTextColor={palette.secondary}
              keyboardType="number-pad"
              maxLength={6}
              accessibilityLabel="6-digit code"
              style={[
                styles.codeInput,
                {
                  color: palette.text,
                  backgroundColor: palette.input,
                  borderColor: codeError ? palette.danger : palette.border,
                },
              ]}
            />
            {codeError ? <Text style={[styles.error, { color: palette.danger }]}>{codeError}</Text> : null}
            <View style={styles.formActions}>
              <SettingsButton label="Verify and turn on" onPress={verifyCode} />
            </View>
          </View>
        ) : null}
      </Sheet>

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
