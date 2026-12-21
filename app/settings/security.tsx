/**
 * Saved login and biometrics — /settings/security
 *
 * Deep link: esogram://settings/security
 *
 * Saved login and biometric login for this device. Password, two-factor and
 * login activity have their own screens in Settings and activity.
 */
import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { deleteSecureToken, setSecureToken } from '@/lib/secureTokens';
import { useSettingsStore } from '@/store/settingsStore';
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
  const settings = useSettingsStore();
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const { notice, show } = useNotice();

  const toggleBiometric = async (value: boolean) => {
    if (!value) {
      updateSetting('biometric', false);
      await deleteSecureToken('savedLoginToken');
      show('Biometric login is off');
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

  return (
    <SettingsScreen title="Saved login and biometrics">
      <SectionHeader title="This device" />
      <SettingsGroup footer="The token stays in the secure store on this device only.">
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
      <SettingsNote
        text="Change your password, two-factor authentication and login activity have their own rows in Settings and activity."
        icon="lock-closed-outline"
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}
