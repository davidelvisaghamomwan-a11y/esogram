/**
 * /finish-signup — the page a Google or Facebook sign-in lands on when this
 * account has no Esogram profile yet.
 *
 * A social sign-in gives the app an email address and often a name. It never
 * gives a username, and it never gives a date of birth. Both are needed to use
 * Esogram, so this page asks for them. Nothing is optional here: the profile is
 * created only when the name, the username and the date of birth are good.
 *
 * The screen is reached from app/index.tsx after
 * `signInWithGoogleIdToken` / `signInWithFacebookAccessToken` answer with
 * `profile: null`. The Firebase session is already live, so
 * `createProfileForSignedInAccount` can make the D1 row.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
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
import {
  ApiError,
  checkUsernameAvailability,
  createProfileForSignedInAccount,
  fetchSessionUser,
  isApiConfigured,
  signOut,
} from '@/lib/api';
import { saveAccountField } from '@/lib/settingsApi';
import { dobProblem, isoFromParts, partsFromISO, type DobParts } from '@/lib/dob';
import { DateOfBirthField } from '@/components/profile/DateOfBirthField';
import { PrimaryButton, ScreenHeader, SectionLabel, useNotice, Notice } from '@/components/profile/ui';

const USERNAME_PATTERN = /^[a-z0-9._]{3,30}$/;

export default function FinishSignupScreen() {
  const params = useLocalSearchParams<{ name?: string }>();
  const theme = useTheme();
  const { gutter } = useLayout();
  const { notice, show } = useNotice();

  const [fullName, setFullName] = useState(typeof params.name === 'string' ? params.name : '');
  const [username, setUsername] = useState('');
  const [dob, setDob] = useState<DobParts>(partsFromISO(''));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handle = username.trim().toLowerCase();
  const birthDate = isoFromParts(dob);

  const leave = async () => {
    // The Firebase session belongs to an account with no profile. Drop it, so
    // the next sign-in starts clean.
    await signOut().catch(() => {});
    router.replace('/');
  };

  const submit = async () => {
    if (busy) return;
    setError('');

    if (!fullName.trim()) {
      setError('Enter your full name.');
      return;
    }
    if (!handle) {
      setError('Choose a username.');
      return;
    }
    if (!USERNAME_PATTERN.test(handle)) {
      setError('Use 3 to 30 letters, numbers, dots or underscores.');
      return;
    }
    const dateError = dobProblem(birthDate);
    if (dateError) {
      setError(dateError);
      return;
    }

    setBusy(true);
    try {
      if (isApiConfigured) {
        const available = await checkUsernameAvailability(handle).catch(() => true);
        if (!available) {
          setError('That username is taken. Choose another.');
          return;
        }
      }

      await createProfileForSignedInAccount(handle, fullName.trim());

      // The date of birth is private and lives on the account row. A failure
      // here must not strand a person whose profile now exists, so it is
      // written best effort and can be changed in Settings.
      await saveAccountField('birthday', birthDate).catch(() => {});

      await fetchSessionUser().catch(() => null);
      show('Profile created');
      router.replace('/home');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'username_taken') {
        setError('That username is taken. Choose another.');
      } else if (err instanceof ApiError && err.code === 'invalid_username') {
        setError('Use 3 to 30 letters, numbers, dots or underscores.');
      } else if (err instanceof ApiError && err.code === 'email_taken') {
        setError('This email already has an account. Go back and sign in with the password.');
      } else if (err instanceof ApiError && err.code === 'sign_in_required') {
        setError('Your sign-in expired. Go back and sign in again.');
      } else if (err instanceof ApiError) {
        setError(err.message || 'Could not create your profile. Try again.');
      } else {
        setError('Could not create your profile. Check your connection and try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      <ScreenHeader title="Finish your profile" onBack={() => void leave()} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: gutter, paddingVertical: 16, paddingBottom: 48 }}>
        <Text style={[styles.intro, { color: theme.textMuted }]}>
          Your username is how people find you, and your date of birth keeps Esogram for people
          aged 13 and over. Both are required.
        </Text>

        <SectionLabel>Full name</SectionLabel>
        <TextInput
          value={fullName}
          onChangeText={setFullName}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={80}
          placeholder="Your full name"
          placeholderTextColor={theme.textMuted}
          accessibilityLabel="Full name"
          style={[styles.input, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
        />

        <SectionLabel>Username</SectionLabel>
        <View style={[styles.inputRow, { backgroundColor: theme.background, borderColor: theme.border }]}>
          <Text style={[styles.at, { color: theme.textMuted }]}>@</Text>
          <TextInput
            value={username}
            onChangeText={(value) => {
              setUsername(value);
              setError('');
            }}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={30}
            placeholder="username"
            placeholderTextColor={theme.textMuted}
            accessibilityLabel="Username"
            style={[styles.inputInline, { color: theme.text }]}
          />
          {handle.length > 0 && USERNAME_PATTERN.test(handle) ? (
            <Ionicons name="checkmark-circle" size={20} color="#2E7D32" />
          ) : null}
        </View>
        <Text style={[styles.helper, { color: theme.textMuted }]}>
          Use 3 to 30 letters, numbers, dots or underscores.
        </Text>

        <SectionLabel>Date of birth</SectionLabel>
        <DateOfBirthField
          value={dob}
          onChange={(next) => {
            setDob(next);
            setError('');
          }}
          hint="Only you can see this."
        />

        {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

        {busy ? (
          <View style={{ paddingVertical: 18, alignItems: 'center' }}>
            <ActivityIndicator color={theme.accent} />
          </View>
        ) : (
          <PrimaryButton label="Create my profile" onPress={() => void submit()} />
        )}

        <Pressable onPress={() => void leave()} style={styles.otherAccount} accessibilityRole="button">
          <Text style={[styles.otherAccountText, { color: theme.textMuted }]}>
            Use a different account
          </Text>
        </Pressable>
      </ScrollView>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  intro: { fontSize: 14, lineHeight: 20, marginBottom: 14 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  at: { fontSize: 16, fontWeight: '600' },
  inputInline: { flex: 1, fontSize: 15, paddingVertical: 10 },
  helper: { fontSize: 12, marginTop: 6 },
  error: { fontSize: 13, marginTop: 14 },
  otherAccount: { minHeight: 48, justifyContent: 'center', marginTop: 18 },
  otherAccountText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
});
