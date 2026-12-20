/**
 * Two-factor authentication — /settings/security/2fa
 *
 * Deep link: esogram://settings/security/2fa
 *
 * The server creates the authenticator key, verifies the code, and issues
 * recovery codes and a trusted-device token. Recovery codes are shown once.
 */
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Share, StyleSheet, Text, TextInput, View } from 'react-native';
import QRCode from 'qrcode';
import { useSettingsPalette } from '@/lib/settingsTheme';
import {
  disableTwoFactorRemote,
  enableTwoFactorRemote,
  listTwoFactorDevices,
  removeTwoFactorDeviceRemote,
  regenerateBackupCodesRemote,
  startTwoFactorSetup,
  type TwoFactorDevice,
} from '@/lib/settingsApi';
import { setTwoFactorDeviceToken } from '@/lib/api';
import { isApiConfigured } from '@/lib/config';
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
import { Notice, useNotice } from '@/components/profile/ui';
import { confirm } from '@/utils/confirm';

const METHODS: { value: TwoFactorMethod; label: string; body: string; icon: 'phone-portrait-outline' | 'chatbubble-outline' | 'apps-outline' }[] = [
  {
    value: 'authenticator',
    label: 'Authenticator app',
    body: 'A code from 1Password, Google Authenticator or Authy.',
    icon: 'apps-outline',
  },
  { value: 'sms', label: 'Text message (SMS)', body: 'A code to the phone on the account.', icon: 'phone-portrait-outline' },
  { value: 'whatsapp', label: 'WhatsApp', body: 'A code in a WhatsApp message.', icon: 'chatbubble-outline' },
];

export default function TwoFactorScreen() {
  const palette = useSettingsPalette();
  const twoFactor = useSettingsStore((state) => state.twoFactor);
  const methodSaved = useSettingsStore((state) => state.twoFactorMethod);
  const backupCodes = useSettingsStore((state) => state.backupCodes);
  const trustedDevices = useSettingsStore((state) => state.trustedDevices);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const setBackupCodes = useSettingsStore((state) => state.setBackupCodes);
  const removeTrustedDevice = useSettingsStore((state) => state.removeTrustedDevice);
  const { notice, show } = useNotice();

  const [method, setMethod] = useState<TwoFactorMethod | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState('');
  const [otpauth, setOtpauth] = useState('');
  const [qrMatrix, setQrMatrix] = useState<boolean[][]>([]);
  const [codesOpen, setCodesOpen] = useState(false);
  // Turning it off, or setting a second method, needs the current code.
  const [disabling, setDisabling] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [remoteDevices, setRemoteDevices] = useState<TwoFactorDevice[]>([]);

  useEffect(() => {
    if (!otpauth) { setQrMatrix([]); return; }
    try {
      const qr = QRCode.create(otpauth, { errorCorrectionLevel: 'M' });
      const size = qr.modules.size;
      const data = qr.modules.data;
      setQrMatrix(Array.from({ length: size }, (_, row) =>
        Array.from({ length: size }, (_, column) => Boolean(data[row * size + column]))
      ));
    } catch {
      setQrMatrix([]);
    }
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

  const verify = async () => {
    if (!method) {
      setError('Choose a method first.');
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

    const result = await enableTwoFactorRemote(method, code);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (result.deviceToken) {
      setTwoFactorDeviceToken(result.deviceToken);
      await setSecureToken('twoFactorDevice', result.deviceToken);
    }
    setBackupCodes(result.backupCodes);
    updateSetting('twoFactor', true);
    updateSetting('twoFactorMethod', method);
    setCode('');
    setError('');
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
    if (isApiConfigured && !/^\d{6}$/.test(typed)) {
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
    if (isApiConfigured) {
      setBusy(true);
      const result = await disableTwoFactorRemote(typed);
      setBusy(false);
      if (!result.ok) {
        setDisabling(true);
        setError(result.message);
        return;
      }
    }
    updateSetting('twoFactor', false);
    updateSetting('twoFactorMethod', null);
    setBackupCodes([]);
    setMethod(null);
    setDisabling(false);
    setCode('');
    setError('');
    await deleteSecureToken('twoFactorSecret');
    await deleteSecureToken('twoFactorDevice');
    setTwoFactorDeviceToken(null);
    show('Two-factor authentication is off');
  };

  const regenerate = async () => {
    if (!isApiConfigured || !/^\d{6}$/.test(code)) {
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
    const body = `Instagram backup codes for this account\n\n${backupCodes.join('\n')}\n\nEach code works once.`;
    await Clipboard.setStringAsync(body);
    try {
      await Share.share({ message: body, title: 'Instagram backup codes' });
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
            ? `On · ${METHODS.find((item) => item.value === methodSaved)?.label ?? 'Authenticator app'}`
            : 'A second step at login, so a stolen password is not enough.'
        }>
        <SettingsToggleRow
          title="Two-factor authentication"
          subtitle={twoFactor ? 'On for this account' : 'Off'}
          icon="shield-checkmark-outline"
          value={twoFactor}
          onChange={(value) => {
            if (value) {
              setMethod('authenticator');
              setCode('');
              setError('');
              setSecret('');
              setOtpauth('');
              if (!isApiConfigured) {
                show('Connect to your account to set up two-factor authentication.');
                return;
              }
              setBusy(true);
              void startTwoFactorSetup('authenticator').then((setup) => {
                setBusy(false);
                if (setup?.secret && setup.otpauth) {
                  setSecret(setup.secret);
                  setOtpauth(setup.otpauth);
                } else {
                  setMethod(null);
                  show('Could not start setup. Check your connection and try again.');
                }
              });
              return;
            }
            void turnOff();
          }}
        />
      </SettingsGroup>

      {twoFactor && disabling ? (
        <View style={styles.codeBlock}>
          <Text style={[styles.label, { color: palette.secondary }]}>Current code</Text>
          <TextInput
            value={code}
            onChangeText={(value) => {
              setCode(value.replace(/\D/g, '').slice(0, 6));
              setError('');
            }}
            placeholder="123456"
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
          <SectionHeader title="Choose a method" />
          <SettingsGroup footer="You can add a second method later. The authenticator app works without a phone signal.">
            {METHODS.map((item) => (
              <SettingsRow
                key={item.value}
                title={item.label}
                subtitle={item.body}
                icon={item.icon}
                showChevron={false}
                onPress={() => {
                  if (busy) return;
                  setMethod(null);
                  setSecret('');
                  setOtpauth('');
                  setCode('');
                  setError('');
                  if (!isApiConfigured) {
                    show('Connect to your account to set up two-factor authentication.');
                    return;
                  }
                  if (item.value !== 'authenticator') {
                    show('This method is not enabled yet. Please use an authenticator app.');
                    return;
                  }
                  // The server makes the secret; the screen must not invent one.
                  setBusy(true);
                  void startTwoFactorSetup(item.value).then((setup) => {
                    setBusy(false);
                    if (setup?.secret && setup.otpauth) {
                      setSecret(setup.secret);
                      setOtpauth(setup.otpauth);
                      setMethod(item.value);
                    } else show('Could not start setup. Check your connection.');
                  });
                }}
                right={
                  method === item.value ? (
                    <Text style={{ color: palette.accent, fontSize: 14, fontWeight: '700' }}>Chosen</Text>
                  ) : null
                }
              />
            ))}
          </SettingsGroup>

          {method === 'authenticator' ? (
            <SettingsGroup footer="Scan this QR code with Google Authenticator, 1Password or Authy. If scanning is unavailable, enter the setup key manually.">
              <View style={styles.qrWrap}>
                {qrMatrix.length ? (
                  <View accessibilityLabel="Authenticator setup QR code" style={styles.qrCode}>
                    {qrMatrix.map((line, rowIndex) => (
                      <View key={`qr-row-${rowIndex}`} style={styles.qrLine}>
                        {line.map((dark, columnIndex) => (
                          <View key={`qr-cell-${rowIndex}-${columnIndex}`} style={[styles.qrCell, { backgroundColor: dark ? '#111111' : '#FFFFFF' }]} />
                        ))}
                      </View>
                    ))}
                  </View>
                ) : <Text style={[styles.secretLabel, { color: palette.secondary }]}>Preparing secure QR code…</Text>}
                <Text style={[styles.secretLabel, { color: palette.secondary }]}>Manual setup key</Text>
                <Text style={[styles.secret, { color: palette.text }]}>{secret}</Text>
                <SettingsInlineButton
                  label="Copy key"
                  onPress={() => void copy(secret, 'Setup key')}
                  accessibilityLabel="Copy setup key"
                />
              </View>
            </SettingsGroup>
          ) : method ? (
            <SettingsGroup>
              <SettingsRow
                title={method === 'sms' ? 'Code sent by SMS' : 'Code sent by WhatsApp'}
                subtitle="A code goes to the phone number on the account."
                icon="paper-plane-outline"
                showChevron={false}
              />
            </SettingsGroup>
          ) : null}

          {method ? (
            <View style={styles.codeBlock}>
              <Text style={[styles.label, { color: palette.secondary }]}>6-digit code</Text>
              <TextInput
                value={code}
                onChangeText={(value) => {
                  setCode(value.replace(/\D/g, '').slice(0, 6));
                  setError('');
                }}
                placeholder="123456"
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
          <SettingsGroup>
            {METHODS.map((item) => {
              const active = methodSaved === item.value;
              return (
                <SettingsRow
                  key={item.value}
                  title={item.label}
                  subtitle={active ? 'Active' : 'Add as a second method'}
                  icon={item.icon}
                  showChevron={false}
                  right={
                    active ? (
                      <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '700' }}>On</Text>
                    ) : (
                      <Text style={{ color: palette.secondary }}>Unavailable</Text>
                    )
                  }
                />
              );
            })}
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
                placeholder="123456"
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
  qrCode: { padding: 10, backgroundColor: '#FFFFFF', alignSelf: 'center' },
  qrLine: { flexDirection: 'row' },
  qrCell: { width: 5, height: 5 },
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
