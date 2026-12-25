import { useEffect, useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { TOUCH_TARGET, useLayout } from '@/lib/layout';
import { type } from '@/lib/typography';
import { LanguageMenu } from '@/components/LanguageMenu';
import {
  ApiError,
  beginFacebookRedirectSignIn,
  checkUsernameAvailability,
  completeGoogleRedirectSignIn,
  isApiConfigured,
  signInWithFacebookAccessToken,
  signUp,
} from '@/lib/api';
import { isFacebookConfigured, isFirebaseConfigured } from '@/lib/config';
import {
  facebookAccessTokenFromResult,
  facebookAuthErrorMessage,
  useFacebookAuthRequest,
} from '@/lib/facebookAuth';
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
  const { width, gutter } = useLayout();
  const logoSize = Math.round(Math.min(96, Math.max(64, width * 0.22)));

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
  const [facebookBusy, setFacebookBusy] = useState(false);
  const [facebookRequest, , promptFacebook] = useFacebookAuthRequest();
  const [usernameStatus, setUsernameStatus] = useState('');
  const [checkingUsername, setCheckingUsername] = useState(false);
  // The rule answers as you type, before any request goes out.
  const handleProblem = username.length ? usernameError(normalizeUsername(username)) : null;

  // Complete a Firebase web OAuth redirect (e.g. Facebook) when returning to /createaccount.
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
        setError(err instanceof ApiError ? err.message : (err instanceof Error ? err.message : 'Facebook sign-in failed.'));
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

  const handleFacebookLogin = async () => {
    if (busy || facebookBusy) return;
    setError('');
    if (Platform.OS === 'web') {
      if (!isFirebaseConfigured) {
        setError(t.login.notConfigured);
        return;
      }
      setFacebookBusy(true);
      try {
        await beginFacebookRedirectSignIn();
      } catch (err) {
        if (err instanceof ApiError && (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request')) return;
        if (isAccountDisabledError(err)) {
          useSuspendedStore.getState().setSuspended(suspendedInfoFromError(err, 'this account'));
          router.replace('/account/suspended');
          return;
        }
        setError(err instanceof ApiError ? err.message : (err instanceof Error ? err.message : 'Facebook sign-in failed.'));
      } finally {
        setFacebookBusy(false);
      }
      return;
    }
    if (!isFacebookConfigured) {
      setError('Facebook sign-in is not configured. Check the Facebook App ID in the build configuration.');
      return;
    }
    if (!facebookRequest) {
      setError('Facebook sign-in is still loading. Try again in a moment.');
      return;
    }
    setFacebookBusy(true);
    try {
      await captureActiveAccountAuth();
      const result = await promptFacebook();
      const resultError = facebookAuthErrorMessage(result);
      if (resultError) throw new Error(resultError);
      const accessToken = facebookAccessTokenFromResult(result);
      if (!accessToken) return;
      const signedIn = await signInWithFacebookAccessToken(accessToken);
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
      setError(err instanceof ApiError ? err.message : (err instanceof Error ? err.message : 'Facebook sign-in failed.'));
    } finally {
      setFacebookBusy(false);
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
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top', 'bottom']}>
<View style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={styles.backArrow}
          />
        </Pressable>
        <LanguageMenu />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <Image
          source={require('../assets/images/icon.png')}
          style={[styles.logo, { width: logoSize, height: logoSize }]}
          resizeMode="contain"
          accessibilityLabel="Esogram"
        />

        <Text style={styles.helper}>{t.createAccount.helper}</Text>

        <TouchableOpacity
          style={styles.facebookRow}
          onPress={handleFacebookLogin}
          disabled={busy || facebookBusy}
          accessibilityRole="button">
          {facebookBusy ? <ActivityIndicator color={theme.facebook} /> : (
            <View style={[styles.facebookBadge, { backgroundColor: theme.facebook }]}>
              <Text style={styles.facebookBadgeText}>f</Text>
            </View>
          )}
          <Text style={[styles.facebookLabel, type.bodyStrong]}>{t.login.facebook}</Text>
        </TouchableOpacity>

        <View style={styles.orRow}>
          <View style={styles.orLine} />
          <Text style={styles.orText}>{t.login.or}</Text>
          <View style={styles.orLine} />
        </View>

        <TextInput
          placeholder={t.createAccount.emailPlaceholder}
          placeholderTextColor={theme.textMuted}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.field}
        />
        <View style={styles.nameRow}>
          <TextInput
            placeholder="Surname"
            placeholderTextColor={theme.textMuted}
            value={surname}
            onChangeText={setSurname}
            autoCapitalize="words"
            autoCorrect={false}
            textContentType="familyName"
            autoComplete="family-name"
            accessibilityLabel="Surname"
            style={[styles.field, styles.nameField]}
          />
          <TextInput
            placeholder="Name"
            placeholderTextColor={theme.textMuted}
            value={firstName}
            onChangeText={setFirstName}
            autoCapitalize="words"
            autoCorrect={false}
            textContentType="givenName"
            autoComplete="given-name"
            accessibilityLabel="Name"
            style={[styles.field, styles.nameField]}
          />
        </View>
        <TextInput
          placeholder={t.createAccount.usernamePlaceholder}
          placeholderTextColor={theme.textMuted}
          value={username}
          onChangeText={(value) => { setUsername(value); setUsernameStatus(''); }}
          onEndEditing={() => checkUsername(username)}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.field}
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
        <Text style={[styles.fieldLabel, type.overline]}>Gender</Text>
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
        <View style={styles.passwordRow}>
          <TextInput
            placeholder={t.createAccount.passwordPlaceholder}
            placeholderTextColor={theme.textMuted}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.passwordInput}
          />
          <TouchableOpacity
            onPress={() => setShowPassword((shown) => !shown)}
            style={styles.showButton}
            accessibilityRole="button">
            <Text style={styles.showLabel}>
              {showPassword ? t.login.hide : t.login.show}
            </Text>
          </TouchableOpacity>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <TouchableOpacity
          style={[styles.primaryButton, busy && styles.primaryButtonBusy]}
          onPress={handleCreate}
          disabled={busy}>
          {busy ? (
            <ActivityIndicator color={theme.onAccent} />
          ) : (
            <Text style={[styles.primaryLabel, type.button]}>{t.createAccount.next}</Text>
          )}
        </TouchableOpacity>

        <Text style={styles.terms}>{t.createAccount.terms}</Text>
      </ScrollView>

      <View style={styles.footer}>
        <Text style={styles.footerText}>{t.createAccount.haveAccountLink} </Text>
        <TouchableOpacity onPress={() => router.replace('/')} style={styles.footerTap}>
          <Text style={[styles.footerLink, type.bodyStrong]}>{t.createAccount.logIn}</Text>
        </TouchableOpacity>
      </View>
    </View>
</SafeAreaView>
  );
};

const makeStyles = (theme) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
    paddingHorizontal: 8,
  },
  iconButton: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backArrow: {
    width: 24,
    height: 24,
    resizeMode: 'contain',
  },
  content: {
    paddingTop: 8,
    paddingBottom: 24,
  },
  logo: {
    borderRadius: 20,
    alignSelf: 'center',
  },
  helper: {
    fontSize: 14,
    color: theme.textMuted,
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 18,
    lineHeight: 19,
  },
  facebookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: TOUCH_TARGET,
  },
  facebookBadge: {
    width: 22,
    height: 22,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  facebookBadgeText: {
    color: theme.onAccent,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 18,
  },
  facebookLabel: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '600',
  },
  facebookNote: {
    color: theme.textMuted,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    marginTop: 18,
    marginBottom: 8,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: theme.border,
  },
  orText: {
    color: theme.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  nameRow: {
    flexDirection: 'row',
    gap: 12,
  },
  nameField: {
    flex: 1,
  },
  dobSection: {
    marginTop: 18,
  },
  field: {
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    minHeight: TOUCH_TARGET,
    paddingVertical: 14,
    fontSize: 15,
    color: theme.text,
  },
  usernameStatus: { color: theme.textMuted, fontSize: 12, marginTop: 6 },
  usernameOk: { color: '#2E7D32', fontWeight: '600' },
  usernameBad: { color: theme.danger },
  fieldLabel: {
    color: theme.textMuted,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 20,
    marginBottom: 6,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  passwordInput: {
    flex: 1,
    minHeight: TOUCH_TARGET,
    paddingVertical: 14,
    fontSize: 15,
    color: theme.text,
  },
  showButton: {
    minWidth: TOUCH_TARGET,
    minHeight: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 8,
  },
  showLabel: {
    color: theme.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  error: {
    color: theme.danger,
    fontSize: 13,
    marginTop: 12,
  },
  primaryButton: {
    backgroundColor: theme.accent,
    borderRadius: 8,
    minHeight: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  primaryButtonBusy: {
    opacity: 0.6,
  },
  primaryLabel: {
    color: theme.onAccent,
    fontWeight: '600',
    fontSize: 15,
  },
  terms: {
    fontSize: 12,
    color: theme.textMuted,
    textAlign: 'center',
    marginTop: 18,
    lineHeight: 17,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: theme.border,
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
    color: theme.accent,
    fontSize: 14,
    fontWeight: '600',
  },
});

export default Createaccount;
