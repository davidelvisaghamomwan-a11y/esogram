/**
 * /login
 *
 * Reached from Log Out, from Add Account, or by deep link instaclone://login.
 * The profile system uses the local demo accounts, so this screen picks one
 * and opens its profile; the full email sign-in stays on `/`.
 */
import { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { Notice, PrimaryButton, useNotice } from '@/components/profile/ui';
import { goReplace } from '@/utils/navigation';

export default function LoginScreen() {
  const theme = useTheme();
  const { gutter } = useLayout();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const replaceMe = useProfileStore((state) => state.replaceMe);
  const { notice, show } = useNotice();
  const [handle, setHandle] = useState('');
  const [error, setError] = useState('');

  const submit = () => {
    const wanted = handle.trim().toLowerCase().replace(/^@/, '');
    if (!wanted) {
      setError('Enter a username.');
      return;
    }
    if (!users[wanted]) {
      setError('No account with that username.');
      return;
    }
    replaceMe(wanted);
    goReplace(`/profile/${wanted}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: gutter, paddingTop: 40 }} keyboardShouldPersistTaps="handled">
          <Text style={[styles.logo, { color: theme.text }]}>Instaclone</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Log in to keep your profile, saved posts and highlights.
          </Text>

          <TextInput
            value={handle}
            onChangeText={(value) => {
              setHandle(value);
              setError('');
            }}
            placeholder="Username"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, { color: theme.text, borderColor: error ? theme.danger : theme.border }]}
            onSubmitEditing={submit}
            returnKeyType="go"
          />
          {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

          <PrimaryButton label="Log in" onPress={submit} />
          <View style={{ height: 8 }} />
          <PrimaryButton label="Use the demo account" variant="secondary" onPress={() => {
            replaceMe('alex_travels');
            show('Logged in as alex_travels');
            goReplace('/profile/alex_travels');
          }} />
          <View style={{ height: 8 }} />
          <PrimaryButton label="Create new account" variant="ghost" onPress={() => goReplace('/createaccount')} />

          <Text style={[styles.section, { color: theme.textMuted }]}>Demo accounts</Text>
          {Object.keys(users).map((user) => (
            <Pressable
              key={user}
              onPress={() => {
                replaceMe(user);
                goReplace(`/profile/${user}`);
              }}
              style={[styles.account, { borderBottomColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`Log in as ${user}`}>
              <Image source={{ uri: users[user].avatar }} style={styles.avatar} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.handle, { color: theme.text }]}>{user}</Text>
                <Text style={[styles.name, { color: theme.textMuted }]}>{users[user].displayName}</Text>
              </View>
              {user === me ? (
                <Text style={[styles.current, { color: theme.accent }]}>Current</Text>
              ) : null}
            </Pressable>
          ))}
        </ScrollView>
        <Notice message={notice} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  logo: { fontSize: 40, fontWeight: '700', textAlign: 'center', letterSpacing: -1 },
  subtitle: { fontSize: 13, textAlign: 'center', marginTop: 8, marginBottom: 28 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    fontSize: 15,
    marginBottom: 8,
  },
  error: { fontSize: 12, marginBottom: 8 },
  section: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 28, marginBottom: 6 },
  account: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  handle: { fontSize: 14, fontWeight: '700' },
  name: { fontSize: 12, marginTop: 2 },
  current: { fontSize: 12, fontWeight: '700' },
});
