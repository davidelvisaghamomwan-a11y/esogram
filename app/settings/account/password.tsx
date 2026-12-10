/**
 * Change password — /settings/account/password
 *
 * Deep link: instaclone://settings/account/password
 *
 * Live checks under the fields: 8 characters, one number, one symbol. The
 * strength bar reads the same rules, so it never says "Strong" for a password
 * that fails the checklist.
 *
 * Flow:
 *   1. Start: read the stored demo password from SecureStore.
 *   2. Save:  compare the current password, POST /api/settings/password.
 *   3. Next:  ask whether to log out other devices, then go back.
 *
 * The real credential is Firebase's; this vault (`lib/passwordVault.ts`) lets
 * the screen show "Incorrect password" before it sends the request.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { changePassword } from '@/lib/settingsApi';
import {
  checkPassword,
  passwordRules,
  readPassword,
  savePassword,
} from '@/lib/passwordVault';
import { useAccountStore } from '@/store/accountStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

const STRENGTH_COLORS = { weak: '#FF3040', medium: '#FFB43A', strong: '#2E7D32' } as const;

export default function ChangePasswordScreen() {
  const palette = useSettingsPalette();
  const activeId = useAccountStore((state) => state.activeId);
  const logoutOtherDevices = useSettingsStore((state) => state.logoutOtherDevices);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const { notice, show } = useNotice();

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmValue, setConfirmValue] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [askLogout, setAskLogout] = useState(false);

  useEffect(() => {
    // A saved demo password makes the first change behave like a real one.
    void readPassword(activeId).catch(() => null);
  }, [activeId]);

  const rules = passwordRules(next);
  const strength = checkPassword(next);
  const matches = next.length > 0 && next === confirmValue;
  const canSave = Boolean(current) && strength.score === 3 && matches && !busy;

  const save = async () => {
    setError('');
    if (!current) {
      setError('Enter your current password.');
      return;
    }
    if (strength.score !== 3) {
      setError('The new password must have 8 characters, one number and one symbol.');
      return;
    }
    if (next !== confirmValue) {
      setError('The two new passwords do not match.');
      return;
    }
    if (next === current) {
      setError('The new password must be different from the current one.');
      return;
    }

    setBusy(true);
    const stored = await readPassword(activeId);
    // No saved password yet: the first change records one. After that a wrong
    // current password is refused before any request goes out.
    if (stored && stored !== current) {
      setBusy(false);
      setError('Incorrect password.');
      return;
    }

    const result = await changePassword(current, next);
    await savePassword(activeId, next);
    updateSetting('lastPasswordChange', new Date().toISOString());
    setBusy(false);
    setCurrent('');
    setNext('');
    setConfirmValue('');
    setShowCurrent(false);
    setShowNext(false);
    if (!result.ok && !result.offline) {
      setError(result.message || 'The password could not be changed.');
      return;
    }
    show(result.ok ? 'Password changed' : 'Password changed on this device');
    // The second step of the brief: keep other devices signed in or not.
    setAskLogout(true);
  };

  return (
    <SettingsScreen title="Change password">
      <SectionHeader title="Current password" />
      <SettingsGroup>
        <View style={styles.field}>
          <TextInput
            value={current}
            onChangeText={(value) => {
              setCurrent(value);
              setError('');
            }}
            placeholder="Current password"
            placeholderTextColor={palette.secondary}
            secureTextEntry={!showCurrent}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Current password"
            style={[
              styles.input,
              { color: palette.text, backgroundColor: palette.input, borderColor: palette.border },
            ]}
          />
          <Text
            onPress={() => setShowCurrent((value) => !value)}
            accessibilityRole="button"
            accessibilityLabel={showCurrent ? 'Hide current password' : 'Show current password'}
            style={styles.eye}>
            <Ionicons
              name={showCurrent ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={palette.secondary}
            />
          </Text>
        </View>
        <Text
          onPress={() => go('/forgot-password')}
          accessibilityRole="link"
          style={[styles.forgot, { color: palette.accent }]}>
          Forgot password?
        </Text>
      </SettingsGroup>

      <SectionHeader title="New password" />
      <SettingsGroup>
        <View style={styles.field}>
          <TextInput
            value={next}
            onChangeText={(value) => {
              setNext(value);
              setError('');
            }}
            placeholder="New password"
            placeholderTextColor={palette.secondary}
            secureTextEntry={!showNext}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="New password"
            style={[
              styles.input,
              { color: palette.text, backgroundColor: palette.input, borderColor: palette.border },
            ]}
          />
          <Text
            onPress={() => setShowNext((value) => !value)}
            accessibilityRole="button"
            accessibilityLabel={showNext ? 'Hide new password' : 'Show new password'}
            style={styles.eye}>
            <Ionicons
              name={showNext ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={palette.secondary}
            />
          </Text>
        </View>

        {/* Strength: three bars, one per rule passed. */}
        {next ? (
          <View style={styles.strengthRow}>
            {[1, 2, 3].map((step) => (
              <View
                key={step}
                style={[
                  styles.strengthBar,
                  {
                    backgroundColor:
                      strength.score >= step ? STRENGTH_COLORS[strength.color] : palette.border,
                  },
                ]}
              />
            ))}
            <Text style={[styles.strengthLabel, { color: STRENGTH_COLORS[strength.color] }]}>
              {strength.label}
            </Text>
          </View>
        ) : null}

        <View style={styles.rules}>
          {[
            { key: 'length', label: 'At least 8 characters', ok: rules.length },
            { key: 'number', label: 'One number', ok: rules.number },
            { key: 'symbol', label: 'One symbol (!, ?, #…)', ok: rules.symbol },
          ].map((rule) => (
            <View key={rule.key} style={styles.rule}>
              <Ionicons
                name={rule.ok ? 'checkmark-circle' : 'ellipse-outline'}
                size={16}
                color={rule.ok ? '#2E7D32' : palette.secondary}
              />
              <Text style={[styles.ruleText, { color: rule.ok ? palette.text : palette.secondary }]}>
                {rule.label}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.field}>
          <TextInput
            value={confirmValue}
            onChangeText={(value) => {
              setConfirmValue(value);
              setError('');
            }}
            placeholder="Confirm new password"
            placeholderTextColor={palette.secondary}
            secureTextEntry={!showNext}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Confirm new password"
            style={[
              styles.input,
              {
                color: palette.text,
                backgroundColor: palette.input,
                borderColor: confirmValue && !matches ? palette.danger : palette.border,
              },
            ]}
          />
        </View>
        {confirmValue && !matches ? (
          <Text style={[styles.helper, { color: palette.danger }]}>
            The two passwords do not match yet.
          </Text>
        ) : null}
      </SettingsGroup>

      {error ? <Text style={[styles.error, { color: palette.danger }]}>{error}</Text> : null}

      <View style={styles.actions}>
        <SettingsButton
          label={busy ? 'Saving…' : 'Save new password'}
          onPress={() => void save()}
          disabled={!canSave}
        />
      </View>

      <SettingsRow
        title="Where you are signed in"
        subtitle="Change the password here, then log out other devices."
        icon="phone-portrait-outline"
        onPress={() => go('/settings/security/login-activity')}
      />
      <SettingsNote
        text="Use a password you do not use anywhere else. A password manager can make and remember one for you."
        icon="lock-closed-outline"
      />

      <Sheet visible={askLogout} onClose={() => setAskLogout(false)} title="Log out other devices?">
        <Text style={[styles.sheetBody, { color: palette.secondary }]}>
          The new password is on this account. Log out the other devices so they must use it.
        </Text>
        <View style={styles.sheetActions}>
          <SettingsButton
            label="Log out other devices"
            variant="danger"
            onPress={() => {
              logoutOtherDevices();
              setAskLogout(false);
              show('Other devices logged out');
              setTimeout(() => goBack('/settings/account'), 500);
            }}
          />
          <SettingsButton
            label="No, keep them signed in"
            variant="secondary"
            onPress={() => {
              setAskLogout(false);
              setTimeout(() => goBack('/settings/account'), 200);
            }}
          />
        </View>
      </Sheet>

      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  input: {
    flex: 1,
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  eye: { position: 'absolute', right: 28, padding: 6 },
  forgot: { fontSize: 14, fontWeight: '600', paddingHorizontal: 16, paddingBottom: 12 },
  strengthRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 16, paddingTop: 4 },
  strengthBar: { flex: 1, height: 4, borderRadius: 2 },
  strengthLabel: { fontSize: 12, fontWeight: '700', marginLeft: 6, minWidth: 52 },
  rules: { paddingHorizontal: 16, paddingVertical: 10, gap: 6 },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ruleText: { fontSize: 13 },
  helper: { fontSize: 12, paddingHorizontal: 16, paddingBottom: 8 },
  error: { fontSize: 13, paddingHorizontal: 16, paddingTop: 12 },
  actions: { paddingHorizontal: 16, paddingTop: 16 },
  sheetBody: { fontSize: 13, lineHeight: 19, paddingVertical: 8 },
  sheetActions: { gap: 8, paddingTop: 8 },
});
