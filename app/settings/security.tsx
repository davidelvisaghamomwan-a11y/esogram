/**
 * Saved login and biometrics — /settings/security
 *
 * Deep link: esogram://settings/security
 *
 * Saved login and biometric login for this device. Password, two-factor and
 * login activity have their own screens in Settings and activity.
 */
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { savedLoginEnabled, savedLoginStorageAvailable, setSavedLoginEnabled } from '@/lib/firebase';
import { biometricLoginEnabled, disableBiometricLogin, enableBiometricLogin } from '@/lib/biometricLogin';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';

export default function SecurityScreen() {
  useSettingsPalette();
  const { notice, show } = useNotice();
  const [savedLogin, setSavedLogin] = useState<boolean | null>(null);
  const [storageAvailable, setStorageAvailable] = useState(false);
  const [biometric, setBiometric] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    Promise.all([savedLoginEnabled(), biometricLoginEnabled(), savedLoginStorageAvailable()]).then(([saved, enabled, available]) => {
      if (mounted) {
        setSavedLogin(saved);
        setBiometric(enabled);
        setStorageAvailable(available);
        if (!available) show('Secure login storage is unavailable on this device.');
      }
    }).catch(() => { if (mounted) show('Could not load device login settings.'); });
    return () => { mounted = false; };
  }, [show]);

  const toggleBiometric = async (value: boolean) => {
    setBusy(true);
    try {
      if (value) await enableBiometricLogin();
      else await disableBiometricLogin();
      setBiometric(value);
      show(value ? 'Biometric login is on' : 'Biometric login is off');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Could not change biometric login.');
    } finally {
      setBusy(false);
    }
  };

  const toggleSavedLogin = async (value: boolean) => {
    setBusy(true);
    try {
      await setSavedLoginEnabled(value);
      setSavedLogin(value);
      show(value ? 'Your session will be saved on this device' : 'Your session will not be saved after this session');
    } catch (error) {
      setSavedLogin(await savedLoginEnabled().catch(() => null));
      show(error instanceof Error ? error.message : 'Could not change saved login.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsScreen title="Saved login and biometrics">
      <SectionHeader title="This device" />
      <SettingsGroup footer="Biometric login keeps a protected credential on this device after logout. Two-factor authentication may still be required.">
        <SettingsToggleRow
          title="Saved login info"
          subtitle="Stay signed in when you reopen the app."
          icon="save-outline"
          value={savedLogin ?? false}
          onChange={toggleSavedLogin}
          disabled={busy || savedLogin === null || (!storageAvailable && !savedLogin)}
        />
        <SettingsToggleRow
          title="Biometric login"
          subtitle={Platform.OS === 'web' ? 'Available on supported phones.' : 'Use Face ID or a fingerprint after logging out.'}
          icon="finger-print-outline"
          value={biometric ?? false}
          onChange={toggleBiometric}
          disabled={busy || biometric === null || Platform.OS === 'web'}
        />
      </SettingsGroup>
      <SettingsNote
        text="Change your password, two-factor authentication and login activity have their own rows in Settings and activity."
        icon="lock-closed-outline"
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}
