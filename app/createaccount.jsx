import { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Roboto_400Regular,
  Roboto_500Medium,
  Roboto_600SemiBold,
  useFonts,
} from '@expo-google-fonts/roboto';
import { router, useLocalSearchParams } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { TOUCH_TARGET, useLayout } from '@/lib/layout';
import { LanguageMenu } from '@/components/LanguageMenu';
import { ApiError, checkUsernameAvailability, fetchSessionUser, isApiConfigured, refreshEmailVerified, sendVerificationEmail, signOut, signUp } from '@/lib/api';
import { isFirebaseConfigured } from '@/lib/config';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';

const USERNAME_PATTERN = /^[a-z0-9._]{3,30}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const Createaccount = () => {
  const params = useLocalSearchParams();
  const theme = useTheme();
  const styles = makeStyles(theme);
  const { width, gutter } = useLayout();
  const logoSize = Math.round(Math.min(96, Math.max(64, width * 0.22)));
  const [fontsLoaded, fontError] = useFonts({
    Roboto_500Medium,
    Roboto_400Regular,
    Roboto_600SemiBold,
  });

  const { t } = useLanguage();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [birthday, setBirthday] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [focused, setFocused] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [usernameStatus, setUsernameStatus] = useState('');
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState(null);
  const [verifyPending, setVerifyPending] = useState(params.verify === '1');
  const [verifyNotice, setVerifyNotice] = useState('');

  useEffect(() => {
    const handle = username.trim().toLowerCase();
    setUsernameAvailable(null);
    setUsernameStatus('');
    setCheckingUsername(false);
    if (!USERNAME_PATTERN.test(handle) || !isApiConfigured) return;
    let active = true;
    const timer = setTimeout(async () => {
      setCheckingUsername(true);
      try {
        const available = await checkUsernameAvailability(handle);
        if (!active) return;
        setUsernameAvailable(available);
        setUsernameStatus(available ? 'Username is available' : 'That username is already taken');
      } catch {
        if (active) setUsernameStatus('Could not check username. It will be checked when you register.');
      } finally {
        if (active) setCheckingUsername(false);
      }
    }, 500);
    return () => { active = false; clearTimeout(timer); };
  }, [username]);

  const passwordScore = [password.length >= 8, /[a-z]/.test(password) && /[A-Z]/.test(password), /\d/.test(password), /[^a-zA-Z0-9]/.test(password)].filter(Boolean).length;
  const fieldStyle = (name) => [styles.field, { borderColor: focused === name ? theme.accent : theme.border }];

  const checkVerification = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (!(await refreshEmailVerified())) {
        setError('Verify your email first, then try again.');
      } else if (await fetchSessionUser()) {
        await useAccountDeleteStore.getState().reset();
        router.replace('/home');
      } else {
        setError('Your email is verified. Sign in to finish setting up your profile.');
      }
    } catch {
      setError('Could not check your email. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const resendVerification = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await sendVerificationEmail();
      setVerifyNotice('Verification email sent. Check your inbox and spam folder.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the email. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async () => {
    if (busy) return;
    setError('');

    const handle = username.trim().toLowerCase();

    // Offline preview: no Worker, so there is nothing to register against.
    if (!isApiConfigured) {
      setError(t.login.notConfigured);
      return;
    }
    if (!isFirebaseConfigured) {
      setError(t.login.notConfigured);
      return;
    }
    if (!USERNAME_PATTERN.test(handle)) {
      setError(t.createAccount.invalidUsername);
      return;
    }
    const address = email.trim().toLowerCase();
    if (!displayName.trim()) {
      setError('Enter your full name.');
      return;
    }
    if (!EMAIL_PATTERN.test(address)) {
      setError(t.createAccount.invalidEmail);
      return;
    }
    if (password.length < 8) {
      setError(t.createAccount.weakPassword);
      return;
    }
    if (usernameAvailable === false) {
      setError('That username is already taken.');
      return;
    }
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthday.trim());
    const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null;
    if (!date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== birthday.trim()) {
      setError('Enter a valid date of birth as YYYY-MM-DD.');
      return;
    }
    const today = new Date();
    const age = today.getUTCFullYear() - date.getUTCFullYear() - (today.getUTCMonth() < date.getUTCMonth() || (today.getUTCMonth() === date.getUTCMonth() && today.getUTCDate() < date.getUTCDate()) ? 1 : 0);
    if (age < 13 || age > 120) {
      setError('You must be at least 13 years old. Check your date of birth.');
      return;
    }
    if (!acceptedTerms) {
      setError('Please agree to the terms and privacy policy.');
      return;
    }

    setBusy(true);
    try {
      const result = await signUp(handle, password, displayName.trim(), address, birthday.trim());
      setVerifyPending(true);
      setVerifyNotice(result.verificationEmailSent ? 'Check your inbox and spam folder for a verification link.' : 'We could not send the verification email. Please resend it below.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(
          err.code === 'email_taken' || err.code === 'auth/email-already-in-use'
            ? t.createAccount.emailTaken
            : t.createAccount.usernameTaken
        );
      } else if (err instanceof ApiError && err.code === 'missing_full_name') {
        setError('Enter your full name.');
      } else if (err instanceof ApiError && err.code === 'invalid_email') {
        setError(t.createAccount.invalidEmail);
      } else if (err instanceof ApiError && err.code === 'weak_password') {
        setError(t.createAccount.weakPassword);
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

  if (!fontsLoaded && !fontError) {
    return null; // or a loading spinner
  }

  if (verifyPending) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top', 'bottom']}>
        <View style={[styles.content, { paddingHorizontal: gutter }]}>
          <Text style={styles.helper}>Verify your email before going to the feed. Open the link in your email, then come back here.</Text>
          {verifyNotice ? <Text style={styles.helper}>{verifyNotice}</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <TouchableOpacity style={styles.primaryButton} onPress={checkVerification} disabled={busy}>
            {busy ? <ActivityIndicator color={theme.onAccent} /> : <Text style={styles.primaryLabel}>I verified my email</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={styles.footerTap} onPress={resendVerification} disabled={busy}>
            <Text style={styles.footerLink}>Resend verification email</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.footerTap} onPress={async () => { await signOut(); router.replace('/'); }} disabled={busy}>
            <Text style={styles.footerLink}>Sign in with another account</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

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
          onPress={() => router.replace('/')}>
          <View style={[styles.facebookBadge, { backgroundColor: theme.facebook }]}>
            <Text style={styles.facebookBadgeText}>f</Text>
          </View>
          <Text style={styles.facebookLabel}>Sign in with Google or Facebook</Text>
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
          onFocus={() => setFocused('email')}
          onBlur={() => setFocused('')}
          style={fieldStyle('email')}
        />
        <TextInput
          placeholder="Full name (required)"
          placeholderTextColor={theme.textMuted}
          value={displayName}
          onChangeText={setDisplayName}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={80}
          onFocus={() => setFocused('name')}
          onBlur={() => setFocused('')}
          style={fieldStyle('name')}
        />
        <TextInput
          placeholder={t.createAccount.usernamePlaceholder}
          placeholderTextColor={theme.textMuted}
          value={username}
          onChangeText={setUsername}
          maxLength={30}
          onFocus={() => setFocused('username')}
          onBlur={() => setFocused('')}
          autoCapitalize="none"
          autoCorrect={false}
          style={fieldStyle('username')}
        />
        {checkingUsername ? <Text style={styles.usernameStatus}>Checking username…</Text> : usernameStatus ? <Text style={[styles.usernameStatus, { color: usernameAvailable === true ? theme.closeFriend : usernameAvailable === false ? theme.danger : theme.textMuted }]}>{usernameStatus}</Text> : null}
        <View style={[styles.passwordRow, { borderColor: focused === 'password' ? theme.accent : theme.border }]}>
          <TextInput
            placeholder={t.createAccount.passwordPlaceholder}
            placeholderTextColor={theme.textMuted}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoCorrect={false}
            onFocus={() => setFocused('password')}
            onBlur={() => setFocused('')}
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

        {password ? <View style={styles.strengthRow}><View style={[styles.strengthBar, { width: `${passwordScore * 25}%`, backgroundColor: passwordScore >= 3 ? theme.closeFriend : passwordScore === 2 ? theme.giftAccent : theme.danger }]} /><Text style={styles.usernameStatus}>{passwordScore >= 3 ? 'Strong password' : passwordScore === 2 ? 'Add numbers or symbols' : 'Use at least 8 characters'}</Text></View> : null}
        <TextInput
          placeholder="Date of birth (YYYY-MM-DD)"
          placeholderTextColor={theme.textMuted}
          value={birthday}
          onChangeText={setBirthday}
          maxLength={10}
          onFocus={() => setFocused('birthday')}
          onBlur={() => setFocused('')}
          style={fieldStyle('birthday')}
          accessibilityLabel="Date of birth, year month day"
        />
        <Pressable onPress={() => setAcceptedTerms((value) => !value)} style={styles.termsCheck} accessibilityRole="checkbox" accessibilityState={{ checked: acceptedTerms }}>
          <Ionicons name={acceptedTerms ? 'checkbox' : 'square-outline'} size={22} color={acceptedTerms ? theme.accent : theme.textMuted} />
          <Text style={styles.termsCheckText}>I agree to the Terms of Use and Privacy Policy.</Text>
        </Pressable>
        <View style={styles.legalLinks}>
          <Pressable onPress={() => void Linking.openURL('https://esogram.app/terms').catch(() => setError('Could not open the terms.'))}><Text style={styles.footerLink}>Terms of Use</Text></Pressable>
          <Pressable onPress={() => void Linking.openURL('https://esogram.app/privacy').catch(() => setError('Could not open the privacy policy.'))}><Text style={styles.footerLink}>Privacy Policy</Text></Pressable>
        </View>
        {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}

        <TouchableOpacity
          style={[styles.primaryButton, (busy || !acceptedTerms) && styles.primaryButtonBusy]}
          onPress={handleCreate}
          disabled={busy || !acceptedTerms}>
          {busy ? (
            <ActivityIndicator color={theme.onAccent} />
          ) : (
            <Text style={styles.primaryLabel}>{t.createAccount.next}</Text>
          )}
        </TouchableOpacity>

        <Text style={styles.terms}>{t.createAccount.terms}</Text>
      </ScrollView>

      <View style={styles.footer}>
        <Text style={styles.footerText}>{t.createAccount.haveAccountLink} </Text>
        <TouchableOpacity onPress={() => router.replace('/')} style={styles.footerTap}>
          <Text style={styles.footerLink}>{t.createAccount.logIn}</Text>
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
    fontFamily: 'Roboto_400Regular',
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
  field: {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    backgroundColor: theme.input,
    minHeight: TOUCH_TARGET,
    paddingHorizontal: 14,
    marginTop: 12,
    paddingVertical: 12,
    fontSize: 15,
    color: theme.text,
    fontFamily: 'Roboto_400Regular',
  },
  usernameStatus: { color: theme.textMuted, fontSize: 12, marginTop: 6 },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    backgroundColor: theme.input,
    marginTop: 12,
    paddingHorizontal: 14,
  },
  strengthRow: { marginTop: 6, gap: 4 },
  strengthBar: { height: 4, borderRadius: 2 },
  termsCheck: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH_TARGET, marginTop: 10 },
  termsCheckText: { color: theme.textMuted, fontSize: 12, flex: 1 },
  legalLinks: { flexDirection: 'row', gap: 20, marginLeft: 32 },
  passwordInput: {
    flex: 1,
    minHeight: TOUCH_TARGET,
    paddingVertical: 14,
    fontSize: 15,
    color: theme.text,
    fontFamily: 'Roboto_400Regular',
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
    borderRadius: 12,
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
    fontFamily: 'Roboto_400Regular',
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
