/**
 * /username/fix — an account made before the username rule changed.
 *
 * The Worker answers `username_needs_change` on GET /api/me, and the home
 * screen sends the account here. The new handle follows the same rule as
 * registration and Edit profile. Staff accounts never arrive here.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Notice, PrimaryButton, ScreenHeader, useNotice } from '@/components/profile/ui';
import { ApiError, checkUsernameAvailability, updateMyProfile } from '@/lib/api';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import {
  USERNAME_AVAILABLE,
  USERNAME_HELPER,
  USERNAME_TAKEN,
  normalizeUsername,
  usernameError,
} from '@/lib/username';
import { useProfileStore } from '@/store/profileStore';

export default function FixUsernameScreen() {
  const theme = useTheme();
  const { gutter } = useLayout();
  const { notice, show } = useNotice();
  const me = useProfileStore((state) => state.me);
  const renameMe = useProfileStore((state) => state.renameMe);
  const [value, setValue] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const handle = normalizeUsername(value);
  const problem = usernameError(handle);

  const check = async () => {
    if (problem) {
      setStatus(problem);
      return;
    }
    try {
      const result = await checkUsernameAvailability(handle);
      setStatus(result.available ? USERNAME_AVAILABLE : USERNAME_TAKEN);
    } catch {
      setStatus('');
    }
  };

  const save = async () => {
    if (busy) return;
    if (problem) {
      setStatus(problem);
      return;
    }
    setBusy(true);
    try {
      await updateMyProfile({ username: handle });
      renameMe(handle);
      show('Username updated');
      router.replace('/home');
    } catch (error) {
      setStatus(
        error instanceof ApiError && error.code === 'username_taken'
          ? USERNAME_TAKEN
          : 'Could not save. Check your connection and try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title="Choose a username" subtitle={me ? `@${me}` : undefined} />
      <View style={{ paddingHorizontal: gutter, gap: 12 }}>
        <Text style={[styles.note, { color: theme.textMuted }]}>
          Usernames now need 6 to 30 characters. Pick a new one to keep using your account.
        </Text>
        <TextInput
          value={value}
          onChangeText={(next) => {
            setValue(next);
            setStatus('');
          }}
          onEndEditing={check}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={30}
          placeholder="username"
          placeholderTextColor={theme.textMuted}
          accessibilityLabel="New username"
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
        />
        <Text
          style={[
            styles.helper,
            { color: status === USERNAME_AVAILABLE ? '#2E7D32' : problem || status ? theme.danger : theme.textMuted },
          ]}>
          {status === USERNAME_AVAILABLE ? '✓ Available' : status || problem || USERNAME_HELPER}
        </Text>
        <PrimaryButton label={busy ? 'Saving…' : 'Save username'} onPress={save} />
      </View>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  note: { fontSize: 14, lineHeight: 20 },
  input: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  helper: { fontSize: 12, lineHeight: 18 },
});
