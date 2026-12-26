/**
 * Two-factor authentication — /settings/security/2fa
 *
 * Deep link: esogram://settings/security/2fa
 *
 * Authenticator app only (TOTP): Google Authenticator, Microsoft Authenticator,
 * 1Password, Authy or any TOTP-compatible app. The server creates the secret,
 * verifies the 6-digit code, and issues recovery codes and a trusted-device
 * token. Recovery codes are shown once.
 */
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { qrPngDataUrl } from '@/lib/qrPng';
import { useSettingsPalette } from '@/lib/settingsTheme';
import {
  disableTwoFactorRemote,
  enableTwoFactorRemote,
  fetchTwoFactorState,
  listTwoFactorDevices,
  removeTwoFactorDeviceRemote,
  regenerateBackupCodesRemote,
  startTwoFactorSetup,
  type TwoFactorDevice,
} from '@/lib/settingsApi';
import { forgetTwoFactorDevice, setTwoFactorDeviceToken } from '@/lib/api';
import { isApiConfigured } from '@/lib/config';
import { deleteSecureToken } from '@/lib/secureTokens';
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
import { confirm } from '@/utils/confirm';

const AUTHENTICATOR_HELP =
  'Use Google Authenticator, Microsoft Authenticator, 1Password, Authy or any TOTP-compatible app.';

export default function TwoFactorScreen() {
  const palette = useSettingsPalette();
  const twoFactor = useSettingsStore((state) => state.twoFactor);
  const backupCodes = useSettingsStore((state) => state.backupCodes);
  const trustedDevices = useSettingsStore((state) => state.trustedDevices);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const setBackupCodes = useSettingsStore((state) => state.setBackupCodes);
  const removeTrustedDevice = useSettingsStore((state) => state.removeTrustedDevice);
  const { notice, show } = useNotice();

  const [setupStarted, setSetupStarted] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState('');
  const [otpauth, setOtpauth] = useState('');
  const [qrData, setQrData] = useState('');
  const [codesOpen, setCodesOpen] = useState(false);
  // Turning it off or making new backup codes needs a current code.
  const [disabling, setDisabling] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [remoteDevices, setRemoteDevices] = useState<TwoFactorDevice[]>([]);

  // The toggle stays On while setup is in progress; it turns Off only when the
  // user cancels or the Worker confirms the change.
  const setupPending = !twoFactor && (setupStarted || Boolean(secret));

  const loadServerState = useCallback(async () => {
    if (!isApiConfigured) return;
    const state = await fetchTwoFactorState();
    if (!state) return;
    useSettingsStore.setState({ twoFactor: state.enabled, twoFactorMethod: state.method });
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadServerState();
    }, [loadServerState])
  );

  useEffect(() => {
    let alive = true;
    if (!otpauth) { setQrData(''); return; }
    void qrPngDataUrl(otpauth, 8)
      .then((uri) => { if (alive) setQrData(uri); })
      .catch(() => { if (alive) setQrData(''); });
    return () => { alive = false; };
  }, [otpauth]);

  // The server owns the secret, the spare codes and the trusted devices.
  useEffect(() => {
    if (!isApiConfigured || !twoFactor) return;
    let alive = true;
    void listTwoFactorDevices().then((rows) => {
      if (alive) setRemoteDevices(rows);
    });
    return () => {
      alive = false;
    };
  }, [twoFactor, busy]);

  const clearSetup = () => {
    setSetupStarted(false);
    setSecret('');
    setOtpauth('');
    setQrData('');
    setCode('');
    setError('');
  };

  const beginSetup = async () => {
    if (busy) return;
    setError('');
    setDisabling(false);
    setRegenerating(false);
    if (!isApiConfigured) {
      show('Connect to your account to set up two-factor authentication.');
      return;
    }
    clearSetup();
    setSetupStarted(true);
    setBusy(true);
    const result = await startTwoFactorSetup();
    setBusy(false);
    if (!result.ok) {
      setSetupStarted(false);
      show(result.message);
      return;
    }
    setSecret(result.secret);
    setOtpauth(result.otpauth);
  };

  const verify = async () => {
    if (!setupStarted) {
      setError('Start setup with your authenticator app first.');
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code.');
      return;
    }
    if (!isApiConfigured || !secret) {
      setError('Connect to your account and start setup again.');
      return;
    }
    setBusy(true);

    const result = await enableTwoFactorRemote('authenticator', code);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (result.deviceToken) setTwoFactorDeviceToken(result.deviceToken);
    setBackupCodes(result.backupCodes);
    updateSetting('twoFactor', true);
    updateSetting('twoFactorMethod', 'authenticator');
    clearSetup();
    setCodesOpen(true);
    show('Two-factor authentication is on');
  };

  const turnOff = async () => {
    if (!isApiConfigured) {
      setError('Connect to your account to change two-factor authentication.');
      setDisabling(true);
      return;
    }
    const typed = code.trim();
    if (!/^\d{6}$/.test(typed)) {
      setDisabling(true);
      setError('Enter a current 6-digit code to turn two-factor off.');
      return;
    }
    const ok = await confirm({
      title: 'Turn off two-factor authentication?',
      message: 'Your account will be less secure. A password alone will be enough to sign in.',
      confirmLabel: 'Turn off',
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    const result = await disableTwoFactorRemote(typed);
    setBusy(false);
    if (!result.ok) {
      setDisabling(true);
      setError(result.message);
      return;
    }
    updateSetting('twoFactor', false);
    updateSetting('twoFactorMethod', null);
    setBackupCodes([]);
    setRemoteDevices([]);
    clearSetup();
    setDisabling(false);
    setRegenerating(false);
    await deleteSecureToken('twoFactorSecret');
    await forgetTwoFactorDevice();
    show('Two-factor authentication is off');
  };

  const regenerate = async () => {
    if (!/^\d{6}$/.test(code)) {
      setError('Enter a current 6-digit code and try again.');
      return;
    }
    setBusy(true);
    const codes = await regenerateBackupCodesRemote(code);
    setBusy(false);
    if (!codes || !codes.length) {
      setError('Could not generate codes. Check your code and connection.');
      return;
    }
    setBackupCodes(codes);
    setCode('');
    setError('');
    setRegenerating(false);
    setCodesOpen(true);
  };

  const copy = async (text: string, label: string) => {
    await Clipboard.setStringAsync(text);
    show(`${label} copied`);
  };

  const downloadCodes = async () => {
    const body = `Esogram backup codes for this account\n\n${backupCodes.join('\n')}\n\nEach code works once.`;
    await Clipboard.setStringAsync(body);
    try {
      await Share.share({ message: body, title: 'Esogram backup codes' });
      show('Backup codes ready to save');
    } catch {
      show('Backup codes copied. Paste them in a safe note.');
    }
  };

  const askRemoveDevice = async (id: string, name: string) => {
    const ok = await confirm({
      title: 'Remove this trusted device?',
      message: `${name} will need a 2FA code the next time it signs in.`,
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!ok) return;
    if (isApiConfigured) {
      const result = await removeTwoFactorDeviceRemote(id);
      if (!result.ok) {
        show(result.message);
        return;
      }
      setRemoteDevices(await listTwoFactorDevices());
    } else {
      removeTrustedDevice(id);
    }
    show('Trusted device removed');
  };

  const deviceRows = isApiConfigured
    ? remoteDevices.map((device) => ({ id: device.id, name: device.name, addedAt: device.created_at }))
    : trustedDevices;

  return (
    <SettingsScreen title="Two-factor authentication">
      <SettingsGroup
        footer={
          twoFactor
            ? 'On · Authenticator app'
            : setupPending
              ? 'Finish setup to turn two-factor authentication on.'
              : 'A second step at login, so a stolen password is not enough.'} >
        <SettingsToggleRow
          title="Two-factor authentication"
          subtitle={twoFactor ? 'On for this account' : setupPending ? 'Setting up' : 'Off'}
          icon="shield-checkmark-outline"
          value={twoFactor || setupPending}
          onChange={(value) => {
            if (value) {
              void beginSetup();
              return;
            }
            if (!twoFactor) {
              clearSetup();
              return;
            }
            void turnOff();
          }}
        />
      </SettingsGroup>

      {twoFactor && disabling ? (
        <View style={styles.codeBlock}>
          <Text style={[styles.label, { color: palette.secondary }]}>Current authenticator code</Text>
          <TextInput
            value={code}
            onChangeText={(value) => {
              setCode(value.replace(/\D/g, '').slice(0, 6));
              setError('');
            }}
            placeholder="Code"
            placeholderTextColor={palette.secondary}
            keyboardType="number-pad"
            maxLength={6}
            accessibilityLabel="Current 6-digit code"
            style={[
              styles.codeInput,
              {
                color: palette.text,
                backgroundColor: palette.input,
                borderColor: error ? palette.danger : palette.border,
              },
            ]}
          />
          {error ? <Text style={[styles.error, { color: palette.danger }]}>{error}</Text> : null}
          <SettingsButton
            label={busy ? 'Checking…' : 'Turn off two-factor'}
            onPress={() => void turnOff()}
            variant="danger"
            disabled={busy || code.length !== 6}
          />
        </View>
      ) : null}

      {!twoFactor ? (
        <>
          <SectionHeader title="Authenticator app" />
          <SettingsGroup footer={`${AUTHENTICATOR_HELP} The authenticator app works without a phone signal.`}>
            <SettingsRow
              title="Authenticator app"
              subtitle="Scan a QR code or enter the setup key."
              icon="apps-outline"
              showChevron={false}
              onPress={() => void beginSetup()}
              right={
                setupPending ? (
                  <Text style={{ color: palette.accent, fontSize: 14, fontWeight: '700' }}>Chosen</Text>
                ) : null
              }
            />
          </SettingsGroup>

          {setupPending ? (
            <SettingsGroup footer="Scan this QR code with Google Authenticator, Microsoft Authenticator, 1Password or Authy. If scanning is unavailable, enter the setup key manually.">
              <View style={styles.qrWrap}>
                {qrData ? <Image source={{ uri: qrData }} style={styles.qrImage} accessibilityLabel="Authenticator setup QR code" /> : <Text style={[styles.secretLabel, { color: palette.secondary }]}>{secret ? 'Preparing secure QR code…' : 'Starting secure setup…'}</Text>}
                <Text style={[styles.secretLabel, { color: palette.secondary }]}>Manual setup key</Text>
                <Text style={[styles.secret, { color: palette.text }]}>{secret}</Text>
                <SettingsInlineButton
                  label="Copy key"
                  onPress={() => void copy(secret, 'Setup key')}
                  accessibilityLabel="Copy setup key"
                />
              </View>
            </SettingsGroup>
          ) : null}

          {setupPending ? (
            <View style={styles.codeBlock}>
              <Text style={[styles.label, { color: palette.secondary }]}>6-digit code</Text>
              <TextInput
                value={code}
                onChangeText={(value) => {
                  setCode(value.replace(/\D/g, '').slice(0, 6));
                  setError('');
                }}
                placeholder="Code"
                placeholderTextColor={palette.secondary}
                keyboardType="number-pad"
                maxLength={6}
                accessibilityLabel="6-digit code"
                style={[
                  styles.codeInput,
                  {
                    color: palette.text,
                    backgroundColor: palette.input,
                    borderColor: error ? palette.danger : palette.border,
                  },
                ]}
              />
              {error ? <Text style={[styles.error, { color: palette.danger }]}>{error}</Text> : null}
              <SettingsButton
                label={busy ? 'Checking…' : 'Turn on two-factor'}
                onPress={() => void verify()}
                disabled={busy || code.length !== 6}
              />
            </View>
          ) : null}
        </>
      ) : (
        <>
          <SectionHeader title="Methods" />
          <SettingsGroup footer="Authenticator app is the only method for this account.">
            <SettingsRow
              title="Authenticator app"
              subtitle="Active"
              icon="apps-outline"
              showChevron={false}
              right={
                <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '700' }}>On</Text>
              }
            />
          </SettingsGroup>

          <SectionHeader title="Backup codes" />
          <SettingsGroup footer="Each code works once. Keep them somewhere other than this phone.">
            <SettingsRow
              title="Recovery codes"
              subtitle={backupCodes.length ? 'View your new codes' : 'Codes are shown when generated'}
              icon="document-text-outline"
              onPress={() => {
                if (backupCodes.length) setCodesOpen(true);
                else show('Codes are shown only when created. Generate new codes if you need them.');
              }}
            />
            <SettingsRow
              title="Generate new codes"
              subtitle="The old codes stop working."
              icon="refresh-outline"
              onPress={() => { setRegenerating(true); setDisabling(false); setCode(''); setError(''); }}
            />
          </SettingsGroup>

          {regenerating ? (
            <View style={styles.codeBlock}>
              <Text style={[styles.label, { color: palette.secondary }]}>Current authenticator code</Text>
              <TextInput
                value={code}
                onChangeText={(value) => { setCode(value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
                placeholder="Code"
                placeholderTextColor={palette.secondary}
                keyboardType="number-pad"
                maxLength={6}
                accessibilityLabel="Current authenticator code"
                style={[styles.codeInput, { color: palette.text, backgroundColor: palette.input, borderColor: error ? palette.danger : palette.border }]}
              />
              {error ? <Text style={[styles.error, { color: palette.danger }]}>{error}</Text> : null}
              <SettingsButton label={busy ? 'Checking…' : 'Generate new codes'} onPress={() => void regenerate()} disabled={busy || code.length !== 6} />
            </View>
          ) : null}

          <SectionHeader title="Trusted devices" />
          <SettingsGroup footer="A trusted device skips the second step. Remove one if you no longer use it.">
            {deviceRows.length === 0 ? (
              <SettingsRow title="No trusted devices" showChevron={false} />
            ) : (
              deviceRows.map((device) => (
                <SettingsRow
                  key={device.id}
                  title={device.name}
                  subtitle={`Trusted since ${new Date(device.addedAt).toLocaleDateString()}`}
                  icon="laptop-outline"
                  showChevron={false}
                  right={
                    <SettingsInlineButton
                      label="Remove"
                      destructive
                      onPress={() => void askRemoveDevice(device.id, device.name)}
                      accessibilityLabel={`Remove ${device.name}`}
                    />
                  }
                />
              ))
            )}
          </SettingsGroup>
          <SettingsNote
            text="The setup key stays on the account server. This phone keeps only a device token, and the login asks for a code on a device it does not know."
            icon="lock-closed-outline"
          />
        </>
      )}

      {codesOpen && backupCodes.length ? (
        <View style={styles.codeSheet}>
          <Text style={[styles.sheetTitle, { color: palette.text }]}>Your backup codes</Text>
          <View style={styles.codes}>
            {backupCodes.map((item) => (
              <Text key={item} style={[styles.codeText, { color: palette.text }]}>
                {item}
              </Text>
            ))}
          </View>
          <View style={styles.sheetActions}>
            <SettingsButton label="Copy all" variant="secondary" onPress={() => void copy(backupCodes.join('\n'), 'Backup codes')} />
            <SettingsButton label="Download" variant="secondary" onPress={() => void downloadCodes()} />
            <SettingsButton label="Done" onPress={() => { setCodesOpen(false); setBackupCodes([]); }} />
          </View>
        </View>
      ) : null}

      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  qrWrap: { alignItems: 'center', paddingVertical: 18, gap: 10 },
  qrImage: { width: 240, height: 240, backgroundColor: '#FFFFFF' },
  secretLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 6 },
  secret: { fontSize: 18, fontWeight: '700', letterSpacing: 2 },
  codeBlock: { paddingHorizontal: 16, paddingTop: 18, gap: 8 },
  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  codeInput: {
    minHeight: 52,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    fontSize: 22,
    letterSpacing: 8,
    textAlign: 'center',
  },
  error: { fontSize: 12 },
  codeSheet: {
    marginHorizontal: 16,
    marginTop: 18,
    padding: 16,
    gap: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#DBDBDB',
    backgroundColor: '#FFFFFF',
  },
  sheetTitle: { fontSize: 16, fontWeight: '700' },
  codes: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  codeText: { minWidth: '44%', fontSize: 15, letterSpacing: 1 },
  sheetActions: { gap: 8, paddingTop: 4 },
});
