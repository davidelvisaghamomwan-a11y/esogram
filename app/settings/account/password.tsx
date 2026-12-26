/**
 * Change password — /settings/account/password
 *
 * Deep link: esogram://settings/account/password
 *
 * Live checks under the fields: 8 characters, one number, one symbol. The
 * strength bar reads the same rules, so it never says "Strong" for a password
 * that fails the checklist.
 *
 * Firebase verifies the current password before changing it. After a
 * successful change, the screen offers to log out other devices.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { changePassword } from '@/lib/settingsApi';
import {
  checkPassword,
  clearPassword,
  passwordRules,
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
  const [loggingOutOthers, setLoggingOutOthers] = useState(false);
  const [logoutError, setLogoutError] = useState('');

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
    const result = await changePassword(current, next);
    setBusy(false);
    if (!result.ok) {
      setError(result.message || 'The password could not be changed.');
      return;
    }
    await clearPassword(activeId);
    updateSetting('lastPasswordChange', new Date().toISOString());
    setCurrent('');
    setNext('');
    setConfirmValue('');
    setShowCurrent(false);
    setShowNext(false);
    show('Password changed');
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

      <Sheet visible={askLogout} onClose={() => { if (!loggingOutOthers) setAskLogout(false); }} title="Log out other devices?">
        <Text style={[styles.sheetBody, { color: palette.secondary }]}>
          The new password is on this account. Log out the other devices so they must use it.
        </Text>
        {logoutError ? <Text accessibilityRole="alert" style={[styles.sheetBody, { color: palette.danger }]}>{logoutError}</Text> : null}
        <View style={styles.sheetActions}>
          <SettingsButton
            label={loggingOutOthers ? 'Logging out…' : 'Log out other devices'}
            variant="danger"
            disabled={loggingOutOthers}
            onPress={async () => {
              setLoggingOutOthers(true);
              setLogoutError('');
              try {
                const result = await logoutOtherDevices();
                if (!result.ok) {
                  setLogoutError(result.message || 'Could not log out the other devices.');
                  return;
                }
                setAskLogout(false);
                show('Other devices logged out');
                setTimeout(() => goBack('/settings'), 500);
              } catch {
                setLogoutError('Could not log out the other devices. Please try again.');
              } finally {
                setLoggingOutOthers(false);
              }
            }}
          />
          <SettingsButton
            label="No, keep them signed in"
            variant="secondary"
            disabled={loggingOutOthers}
            onPress={() => {
              setAskLogout(false);
              setTimeout(() => goBack('/settings'), 200);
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
