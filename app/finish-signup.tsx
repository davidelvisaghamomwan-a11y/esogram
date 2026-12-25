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
import { useEffect, useState } from 'react';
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
import { dobProblem, isoFromParts, partsFromISO, type DobParts } from '@/lib/dob';
import { DateOfBirthField } from '@/components/profile/DateOfBirthField';
import { PrimaryButton, ScreenHeader, SectionLabel, useNotice, Notice } from '@/components/profile/ui';
import { USERNAME_HELPER, USERNAME_TAKEN, normalizeUsername, usernameError } from '@/lib/username';
import { rememberAccountProfile } from '@/store/accountStore';



function splitInitialName(raw: unknown): { firstName: string; surname: string } {
  if (typeof raw !== 'string') return { firstName: '', surname: '' };
  const parts = raw.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', surname: '' };
  if (parts.length === 1) return { firstName: parts[0], surname: '' };
  return { firstName: parts[0], surname: parts.slice(1).join(' ') };
}

export default function FinishSignupScreen() {
  const params = useLocalSearchParams<{ name?: string }>();
  const theme = useTheme();
  const { gutter } = useLayout();
  const { notice, show } = useNotice();
  const initialName = splitInitialName(params.name);

  const [surname, setSurname] = useState(initialName.surname);
  const [firstName, setFirstName] = useState(initialName.firstName);
  const [username, setUsername] = useState('');
  const [dob, setDob] = useState<DobParts>(partsFromISO(''));
  const [gender, setGender] = useState('Prefer not to say');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Free handles offered when the typed one is taken.
  const [suggestions, setSuggestions] = useState<string[]>([]);
  // The answer from the Worker for the name in the field.
  const [availability, setAvailability] = useState<'' | 'checking' | 'available' | 'taken'>('');

  const handle = normalizeUsername(username);

  // The rule answers at once; a good name is checked after typing stops.
  useEffect(() => {
    setAvailability('');
    if (!handle || usernameError(handle) || !isApiConfigured) return;
    setAvailability('checking');
    const timer = setTimeout(async () => {
      try {
        const result = await checkUsernameAvailability(handle);
        setAvailability(result.available ? 'available' : 'taken');
      } catch {
        setAvailability('');
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [handle]);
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

    if (!surname.trim()) {
      setError('Enter your surname.');
      return;
    }
    if (!firstName.trim()) {
      setError('Enter your name.');
      return;
    }
    const fullName = `${firstName.trim()} ${surname.trim()}`;
    if (!handle) {
      setError('Choose a username.');
      return;
    }
    const problem = usernameError(handle);
    if (problem) {
      setError(problem);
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
        const check = await checkUsernameAvailability(handle).catch(() => ({
          available: true,
          suggestions: [] as string[],
        }));
        if (!check.available) {
          setSuggestions(check.suggestions);
          setError(USERNAME_TAKEN);
          return;
        }
        setSuggestions([]);
      }

      // The Worker checks the 13+ rule and stores birthday and gender with
      // the new profile. No row is made for anyone below 13.
      const profile = await createProfileForSignedInAccount(handle, fullName, birthDate, gender);
      await rememberAccountProfile(profile).catch(() => false);

      await fetchSessionUser().catch(() => null);
      show('Profile created');
      router.replace('/onboarding' as never);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'username_taken') {
        const check = await checkUsernameAvailability(handle).catch(() => null);
        setSuggestions(check?.suggestions ?? []);
        setError(USERNAME_TAKEN);
      } else if (err instanceof ApiError && err.code === 'invalid_username') {
        setError(usernameError(handle) ?? err.message);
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

        <View style={styles.nameRow}>
          <View style={styles.nameCol}>
            <SectionLabel>Surname</SectionLabel>
            <TextInput
              value={surname}
              onChangeText={setSurname}
              autoCapitalize="words"
              autoCorrect={false}
              maxLength={40}
              placeholder="Surname"
              placeholderTextColor={theme.textMuted}
              accessibilityLabel="Surname"
              style={[styles.input, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
            />
          </View>
          <View style={styles.nameCol}>
            <SectionLabel>Name</SectionLabel>
            <TextInput
              value={firstName}
              onChangeText={setFirstName}
              autoCapitalize="words"
              autoCorrect={false}
              maxLength={40}
              placeholder="Name"
              placeholderTextColor={theme.textMuted}
              accessibilityLabel="Name"
              style={[styles.input, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
            />
          </View>
        </View>

        <SectionLabel>Username</SectionLabel>
        <View style={[styles.inputRow, { backgroundColor: theme.background, borderColor: theme.border }]}>
          <Text style={[styles.at, { color: theme.textMuted }]}>@</Text>
          <TextInput
            value={username}
            onChangeText={(value) => {
              setUsername(value);
              setSuggestions([]);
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
          {handle.length > 0 && !usernameError(handle) ? (
            <Ionicons name="checkmark-circle" size={20} color="#2E7D32" />
          ) : null}
        </View>
        <Text
          style={[
            styles.helper,
            {
              color:
                availability === 'available'
                  ? '#2E7D32'
                  : usernameError(handle) || availability === 'taken'
                    ? theme.danger
                    : theme.textMuted,
              fontWeight: availability === 'available' ? '600' : '400',
            },
          ]}>
          {usernameError(handle)
            ? usernameError(handle)
            : availability === 'available'
              ? '✓ Available'
              : availability === 'taken'
                ? USERNAME_TAKEN
                : availability === 'checking'
                  ? 'Checking username…'
                  : USERNAME_HELPER}
        </Text>

        {/* One username per account: a taken name offers free ones instead. */}
        {suggestions.length ? (
          <View style={styles.suggestions}>
            {suggestions.map((name) => (
              <Pressable
                key={name}
                onPress={() => {
                  setUsername(name);
                  setSuggestions([]);
                  setError('');
                }}
                style={[styles.chip, { borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={`Use the username ${name}`}>
                <Text style={[styles.chipText, { color: theme.text }]}>@{name}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View style={styles.dobSection}>
          <DateOfBirthField
            value={dob}
            onChange={(next) => {
              setDob(next);
              setError('');
            }}
            hint="Only you can see this."
          />
        </View>

        <SectionLabel>Gender</SectionLabel>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          {['Male', 'Female', 'Prefer not to say'].map((option) => {
            const active = gender === option;
            return (
              <Pressable
                key={option}
                onPress={() => setGender(option)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: active ? theme.text : theme.border,
                  backgroundColor: active ? theme.text : theme.background,
                }}>
                <Text style={{ color: active ? theme.background : theme.text, fontWeight: '600' }}>{option}</Text>
              </Pressable>
            );
          })}
        </View>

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
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipText: { fontSize: 14, fontWeight: '600' },
  screen: { flex: 1 },
  intro: { fontSize: 14, lineHeight: 20, marginBottom: 14 },
  nameRow: { flexDirection: 'row', gap: 10 },
  nameCol: { flex: 1 },
  dobSection: { marginTop: 18 },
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
