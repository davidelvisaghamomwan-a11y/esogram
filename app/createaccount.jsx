import { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import {
  Platform,
  Pressable,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { TOUCH_TARGET } from '@/lib/layout';
import { AuthField, AuthGoogleButton, AuthHeroLayout, AuthOrDivider, AuthPrimaryButton } from '@/components/auth/AuthHeroLayout';
import {
  ApiError,
  beginGoogleRedirectSignIn,
  checkUsernameAvailability,
  completeGoogleRedirectSignIn,
  isApiConfigured,
  signInWithGoogleIdToken,
  signUp,
} from '@/lib/api';
import { signInWithGoogleNative } from '@/lib/googleSignIn';
import { isFirebaseConfigured, isGoogleConfigured } from '@/lib/config';
import { isAccountDisabledError } from '@/lib/disabledApi';
import { suspendedInfoFromError } from '@/lib/suspendedApi';
import { useSuspendedStore } from '@/store/suspendedStore';
import { dobProblem, isoFromParts, partsFromISO } from '@/lib/dob';
import { DateOfBirthField } from '@/components/profile/DateOfBirthField';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { captureActiveAccountAuth, rememberAccountProfile } from '@/store/accountStore';
// The rule lives in one place, so every username field agrees.
import { USERNAME_AVAILABLE, USERNAME_TAKEN, normalizeUsername, usernameError } from '@/lib/username';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

WebBrowser.maybeCompleteAuthSession();

const Createaccount = () => {
  const theme = useTheme();
  const styles = makeStyles(theme);

  const { t } = useLanguage();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [surname, setSurname] = useState('');
  const [firstName, setFirstName] = useState('');
  const [dob, setDob] = useState(partsFromISO(''));
  const [gender, setGender] = useState('Prefer not to say');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState('');
  const [checkingUsername, setCheckingUsername] = useState(false);
  // The rule answers as you type, before any request goes out.
  const handleProblem = username.length ? usernameError(normalizeUsername(username)) : null;

  // Complete a Firebase web Google redirect when returning to /createaccount.
  useEffect(() => {
    if (Platform.OS !== 'web' || !isApiConfigured || !isFirebaseConfigured) return;
    let active = true;
    void (async () => {
      try {
        const redirected = await completeGoogleRedirectSignIn();
        if (!active || !redirected) return;
        if (redirected.profile) {
          await useAccountDeleteStore.getState().reset();
          router.replace('/home');
        } else {
          router.replace({ pathname: '/finish-signup', params: { name: redirected.displayName } });
        }
      } catch (err) {
        if (!active) return;
        if (isAccountDisabledError(err)) {
          useSuspendedStore.getState().setSuspended(suspendedInfoFromError(err, 'this account'));
          router.replace('/account/suspended');
          return;
        }
        if (err instanceof ApiError && err.code === 'two_factor_required') {
          router.replace('/');
          return;
        }
        setError(err instanceof ApiError ? err.message : (err instanceof Error ? err.message : 'Google sign-in failed.'));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // A good name is checked shortly after typing stops, so the field can answer
  // "Available" without a submit.
  useEffect(() => {
    if (handleProblem || !username.trim() || !isApiConfigured) return;
    const timer = setTimeout(() => checkUsername(username), 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username, handleProblem]);

  const handleCreate = async () => {
    if (busy) return;
    setError('');

    const handle = normalizeUsername(username);

    // Offline preview: no Worker, so there is nothing to register against.
    if (!isApiConfigured) {
      // A new account leaves the deleted/deactivated flow, so the root guard
      // must stop sending this device back to /account/deleted.
      await useAccountDeleteStore.getState().reset();
      router.replace('/home');
      return;
    }
    if (!isFirebaseConfigured) {
      setError(t.login.notConfigured);
      return;
    }
    const problem = usernameError(handle);
    if (problem) {
      setError(problem);
      return;
    }
    const address = email.trim().toLowerCase();
    if (!surname.trim()) {
      setError('Enter your surname.');
      return;
    }
    if (!firstName.trim()) {
      setError('Enter your name.');
      return;
    }
    const fullName = `${firstName.trim()} ${surname.trim()}`;
    if (!EMAIL_PATTERN.test(address)) {
      setError(t.createAccount.invalidEmail);
      return;
    }
    if (password.length < 8) {
      setError(t.createAccount.weakPassword);
      return;
    }
    // A social app needs a handle and an age check: both are required.
    const birthDate = isoFromParts(dob);
    const dateProblem = dobProblem(birthDate);
    if (dateProblem) {
      setError(dateProblem);
      return;
    }

    setBusy(true);
    try {
      await captureActiveAccountAuth();
      // Email, date of birth and gender go to register together. The Worker
      // refuses the account when the birthday is missing or under 13.
      const profile = await signUp(handle, password, fullName, address, birthDate, gender);
      await rememberAccountProfile(profile).catch(() => false);
      await useAccountDeleteStore.getState().reset();
      router.replace({ pathname: '/verify-email', params: { email: address } });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(
          err.code === 'email_taken' || err.code === 'auth/email-already-in-use'
            ? t.createAccount.emailTaken
            : t.createAccount.usernameTaken
        );
      } else if (err instanceof ApiError && err.code === 'missing_full_name') {
        setError('Enter your surname and name.');
      } else if (err instanceof ApiError && err.code === 'invalid_email') {
        setError(t.createAccount.invalidEmail);
      } else if (err instanceof ApiError && err.code === 'weak_password') {
        setError(t.createAccount.weakPassword);
      } else if (err instanceof ApiError && (err.code === 'underage' || err.code === 'invalid_birthday' || err.code === 'birthday_required' || err.code === 'invalid_gender' || err.code === 'profile_save_failed')) {
        setError(err.message);
      } else if (err instanceof ApiError && err.status === 400) {
        setError(err.message || t.createAccount.invalidUsername);
      } else if (
        err instanceof ApiError &&
        (err.code === 'firebase_not_configured' || err.code === 'auth_not_configured')
      ) {
        setError(t.login.notConfigured);
      } else {
        setError(t.createAccount.failed);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (busy || googleBusy) return;
    setError('');
    if (Platform.OS !== 'web' && !isGoogleConfigured) {
      setError('Google sign-in needs the Android and Web OAuth client IDs to be configured for Esogram.');
      return;
    }
    if (Platform.OS === 'web' && !isFirebaseConfigured) {
      setError(t.login.notConfigured);
      return;
    }
    setGoogleBusy(true);
    try {
      await captureActiveAccountAuth();
      let signedIn;
      if (Platform.OS === 'web') {
        await beginGoogleRedirectSignIn();
        return;
      }
      const outcome = await signInWithGoogleNative();
      if (outcome.status === 'cancelled') return;
      if (outcome.status === 'failed') {
        setError(outcome.message);
        return;
      }
      if (!outcome.idToken) throw new Error('Google did not return an ID token.');
      signedIn = await signInWithGoogleIdToken(outcome.idToken);
      if (signedIn.profile) {
        await rememberAccountProfile(signedIn.profile).catch(() => false);
        await useAccountDeleteStore.getState().reset();
        router.replace('/home');
      } else {
        router.replace({ pathname: '/finish-signup', params: { name: signedIn.displayName } });
      }
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request')) return;
      if (isAccountDisabledError(err)) {
        useSuspendedStore.getState().setSuspended(suspendedInfoFromError(err, 'this account'));
        router.replace('/account/suspended');
        return;
      }
      if (err instanceof ApiError && err.code === 'two_factor_required') {
        router.replace('/');
        return;
      }
      setError(err instanceof ApiError ? err.message : (err instanceof Error ? err.message : 'Google sign-in failed.'));
    } finally {
      setGoogleBusy(false);
    }
  };

  const checkUsername = async (value) => {
    const handle = normalizeUsername(value);
    setUsernameStatus('');
    // A name that breaks the rule is answered here, without a request.
    if (usernameError(handle) || !isApiConfigured) return;
    setCheckingUsername(true);
    try {
      const check = await checkUsernameAvailability(handle);
      setUsernameStatus(
        check.available
          ? USERNAME_AVAILABLE
          : check.suggestions.length
            ? `${USERNAME_TAKEN}. Try ${check.suggestions.map((name) => `@${name}`).join(', ')}.`
            : USERNAME_TAKEN
      );
    } catch {
      setUsernameStatus('Could not check username. It will be checked when you register.');
    } finally {
      setCheckingUsername(false);
    }
  };

  return (
    <AuthHeroLayout
      compactHero
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      footer={
        <View style={styles.footerRow}>
          <Text style={styles.footerText}>{t.createAccount.haveAccountLink} </Text>
          <TouchableOpacity onPress={() => router.replace('/')} style={styles.footerTap}>
            <Text style={styles.footerLink}>{t.createAccount.logIn}</Text>
          </TouchableOpacity>
        </View>
      }>
      <Text style={styles.title}>{t.createAccount.title}</Text>
      <Text style={styles.helper}>{t.createAccount.helper}</Text>

      <AuthGoogleButton
        label="Continue with Google"
        onPress={handleGoogleLogin}
        disabled={busy || googleBusy}
        busy={googleBusy}
        accessibilityLabel="Continue with Google"
      />

      <AuthOrDivider label={t.login.or} />

      <AuthField
        icon="mail-outline"
        placeholder={t.createAccount.emailPlaceholder}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />

      <View style={styles.nameRow}>
        <AuthField
          icon="person-outline"
          placeholder="Surname"
          value={surname}
          onChangeText={setSurname}
          autoCapitalize="words"
          autoCorrect={false}
          textContentType="familyName"
          autoComplete="family-name"
          accessibilityLabel="Surname"
          containerStyle={styles.nameField}
        />
        <AuthField
          icon="person-outline"
          placeholder="Name"
          value={firstName}
          onChangeText={setFirstName}
          autoCapitalize="words"
          autoCorrect={false}
          textContentType="givenName"
          autoComplete="given-name"
          accessibilityLabel="Name"
          containerStyle={styles.nameField}
        />
      </View>

      <AuthField
        icon="at-outline"
        placeholder={t.createAccount.usernamePlaceholder}
        value={username}
        onChangeText={(value) => {
          setUsername(value);
          setUsernameStatus('');
        }}
        onEndEditing={() => checkUsername(username)}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {handleProblem ? (
        <Text style={[styles.usernameStatus, styles.usernameBad]}>{handleProblem}</Text>
      ) : checkingUsername ? (
        <Text style={styles.usernameStatus}>Checking username…</Text>
      ) : usernameStatus ? (
        <Text
          style={[
            styles.usernameStatus,
            usernameStatus === USERNAME_AVAILABLE ? styles.usernameOk : null,
          ]}>
          {usernameStatus === USERNAME_AVAILABLE ? '✓ ' : ''}
          {usernameStatus}
        </Text>
      ) : null}

      <View style={styles.dobSection}>
        <DateOfBirthField
          value={dob}
          onChange={(next) => {
            setDob(next);
            setError('');
          }}
          hint="Required. Only you can see this."
        />
      </View>

      <Text style={styles.fieldLabel}>Gender</Text>
      <View style={styles.genderRow}>
        {['Male', 'Female', 'Prefer not to say'].map((option) => {
          const active = gender === option;
          return (
            <Pressable
              key={option}
              onPress={() => setGender(option)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[
                styles.genderChip,
                {
                  borderColor: active ? theme.gradientPink : theme.border,
                  backgroundColor: active ? theme.gradientPink : theme.background,
                },
              ]}>
              <Text style={[styles.genderChipText, { color: active ? theme.onAccent : theme.text }]}>
                {option}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <AuthField
        icon="lock-closed-outline"
        placeholder={t.login.password}
        value={password}
        onChangeText={setPassword}
        secureTextEntry={!showPassword}
        autoCapitalize="none"
        autoCorrect={false}
        right={
          <TouchableOpacity
            onPress={() => setShowPassword((shown) => !shown)}
            style={styles.eyeButton}
            accessibilityRole="button"
            accessibilityLabel={showPassword ? t.login.hide : t.login.show}>
            <Ionicons
              name={showPassword ? 'eye-off-outline' : 'eye-outline'}
              size={19}
              color={theme.textMuted}
            />
          </TouchableOpacity>
        }
      />
      <Text style={styles.passwordHint}>{t.createAccount.passwordHint}</Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <AuthPrimaryButton
        label={t.createAccount.next}
        onPress={handleCreate}
        busy={busy}
        disabled={busy}
      />

      <Text style={styles.terms}>{t.createAccount.terms}</Text>
    </AuthHeroLayout>
  );
};

const makeStyles = (theme) => ({
  title: {
    color: theme.text,
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  helper: {
    color: theme.textMuted,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  nameRow: {
    flexDirection: 'row',
    gap: 10,
  },
  nameField: {
    flex: 1,
  },
  usernameStatus: {
    color: theme.textMuted,
    fontSize: 12,
    marginTop: -4,
    marginBottom: 10,
    paddingHorizontal: 6,
  },
  usernameOk: {
    color: theme.success,
    fontWeight: '600',
  },
  usernameBad: {
    color: theme.danger,
  },
  dobSection: {
    marginTop: 4,
    marginBottom: 14,
  },
  fieldLabel: {
    color: theme.textMuted,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  genderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  genderChip: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 22,
    borderWidth: 1,
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
  },
  genderChipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  eyeButton: {
    minWidth: 40,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passwordHint: {
    color: theme.textMuted,
    fontSize: 12,
    marginTop: -6,
    marginBottom: 10,
    paddingHorizontal: 6,
  },
  error: {
    color: theme.danger,
    fontSize: 13,
    marginTop: 2,
    marginBottom: 6,
    textAlign: 'center',
  },
  terms: {
    fontSize: 12,
    color: theme.textMuted,
    textAlign: 'center',
    marginTop: 14,
    lineHeight: 17,
    paddingHorizontal: 4,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  footerTap: {
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  footerText: {
    color: theme.textMuted,
    fontSize: 14,
  },
  footerLink: {
    color: theme.gradientPink,
    fontSize: 14,
    fontWeight: '700',
  },
});

export default Createaccount;
