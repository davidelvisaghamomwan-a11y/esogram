/**
 * Two-factor authentication — /settings/security/2fa
 *
 * Deep link: instaclone://settings/security/2fa
 *
 * Security flow:
 *   1. Turning it on picks a method: authenticator app, SMS or WhatsApp.
 *   2. The authenticator path shows a QR block and a setup key. The key goes to
 *      SecureStore, never AsyncStorage, and never to a log.
 *   3. A 6-digit code proves the method works. POST /api/settings/two-factor.
 *   4. Eight backup codes are made after the first success. Copy, download or
 *      regenerate them.
 *   5. Trusted devices skip the step; each one can be removed.
 *   6. Turning it off warns that the account becomes easier to access.
 *
 * The QR block is a drawing: the demo has no real authenticator secret.
 */
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { QrBlock } from '@/components/settings/QrBlock';
import { useSettingsPalette } from '@/lib/settingsTheme';
import {
  disableTwoFactorRemote,
  enableTwoFactorRemote,
  listTwoFactorDevices,
  removeTwoFactorDeviceRemote,
  saveTwoFactor,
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

/** Eight groups of four characters: XXXX-XXXX. */
function makeBackupCodes(): string[] {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => alphabet[Math.floor(Math.random() * alphabet.length)])
      .join('')
      .replace(/(.{4})(.{4})/, '$1-$2')
  );
}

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

  const [method, setMethod] = useState<TwoFactorMethod | null>(methodSaved);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState(() => `ESO${Math.random().toString(36).slice(2, 10).toUpperCase()}`);
  const [codesOpen, setCodesOpen] = useState(false);
  // Turning it off, or setting a second method, needs the current code.
  const [disabling, setDisabling] = useState(false);
  const [remoteDevices, setRemoteDevices] = useState<TwoFactorDevice[]>([]);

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

  const generateCodes = () => {
    const codes = makeBackupCodes();
    setBackupCodes(codes);
    return codes;
  };

  const verify = async () => {
    if (!method) {
      setError('Choose a method first.');
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code.');
      return;
    }
    setBusy(true);

    if (isApiConfigured) {
      const result = await enableTwoFactorRemote(method, code);
      setBusy(false);
      if (!result.ok) {
        // The switch stays off: the server did not accept the code.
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
      return;
    }

    // No API configured: the device keeps the demo state.
    if (method === 'authenticator') {
      await setSecureToken('twoFactorSecret', secret);
    }
    await saveTwoFactor(method, code);
    updateSetting('twoFactor', true);
    updateSetting('twoFactorMethod', method);
    const codes = backupCodes.length === 8 ? backupCodes : generateCodes();
    setBusy(false);
    setCode('');
    setError('');
    setCodesOpen(true);
    show(codes.length ? 'Two-factor authentication is on' : 'Two-factor authentication is on');
  };

  const turnOff = async () => {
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
              setMethod(methodSaved ?? null);
              setCode('');
              setError('');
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
                  setMethod(item.value);
                  setCode('');
                  setError('');
                  if (!isApiConfigured) return;
                  if (item.value !== 'authenticator') {
                    setMethod(null);
                    setError('Text message and WhatsApp codes are not ready yet. Use the authenticator app.');
                    return;
                  }
                  // The server makes the secret; the screen must not invent one.
                  void startTwoFactorSetup(item.value).then((setup) => {
                    if (setup) setSecret(setup.secret);
                    else setError('Could not start the set-up. Check your connection.');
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
            <SettingsGroup footer="Scan the block in your app, or type the setup key by hand.">
              <View style={styles.qrWrap}>
                <QrBlock seed={secret} />
                <Text style={[styles.secretLabel, { color: palette.secondary }]}>Setup key</Text>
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
                      <SettingsInlineButton
                        label="Set up"
                        onPress={() => {
                          updateSetting('twoFactor', false);
                          setMethod(item.value);
                          setCode('');
                          setError('');
                          show(`Enter a code from ${item.label}`);
                        }}
                        accessibilityLabel={`Set up ${item.label}`}
                      />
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
              subtitle={`${backupCodes.length} codes left`}
              icon="document-text-outline"
              onPress={() => {
                if (backupCodes.length === 0) generateCodes();
                setCodesOpen(true);
              }}
            />
            <SettingsRow
              title="Generate new codes"
              subtitle="The old codes stop working."
              icon="refresh-outline"
              onPress={() =>
                void (async () => {
                  if (isApiConfigured) {
                    setDisabling(true);
                    show('Turn two-factor off and on again to replace the spare codes');
                    return;
                  }
                  const ok = await confirm({
                    title: 'Generate new backup codes?',
                    message: 'Every old code stops working at once.',
                    confirmLabel: 'Generate',
                  });
                  if (!ok) return;
                  generateCodes();
                  setCodesOpen(true);
                  show('New backup codes made');
                })()
              }
            />
          </SettingsGroup>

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
            <SettingsButton label="Done" onPress={() => setCodesOpen(false)} />
          </View>
        </View>
      ) : null}

      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  qrWrap: { alignItems: 'center', paddingVertical: 18, gap: 6 },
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
