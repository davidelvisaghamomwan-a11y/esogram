import { useState } from 'react';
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
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { TOUCH_TARGET, useLayout } from '@/lib/layout';
import { LanguageMenu } from '@/components/LanguageMenu';
import { ApiError, checkUsernameAvailability, isApiConfigured, signUp } from '@/lib/api';
import { isFirebaseConfigured } from '@/lib/config';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';

const USERNAME_PATTERN = /^[a-z0-9._]{3,30}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Links for the terms checkbox. Confirm these URLs before release.
const TERMS_URL = 'https://esogram.app/terms';
const PRIVACY_URL = 'https://esogram.app/privacy';

const passwordStrengthOf = (value) => {
  let score = 0;
  if (value.length >= 8) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;
  if (score <= 1) return { label: 'Weak', color: '#FF3B30', percent: 33 };
  if (score <= 2) return { label: 'Medium', color: '#FFC107', percent: 66 };
  return { label: 'Strong', color: '#34C759', percent: 100 };
};

const Createaccount = () => {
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
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [facebookNote, setFacebookNote] = useState('');
  const [usernameStatus, setUsernameStatus] = useState('');
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [agreed, setAgreed] = useState(false);

  const handleCreate = async () => {
    if (busy) return;
    setError('');

    const handle = username.trim().toLowerCase();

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

    setBusy(true);
    try {
      await signUp(handle, password, displayName.trim(), address);
      await useAccountDeleteStore.getState().reset();
      router.replace('/home');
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

  const checkUsername = async (value) => {
    const handle = value.trim().toLowerCase();
    setUsernameStatus('');
    if (!USERNAME_PATTERN.test(handle) || !isApiConfigured) return;
    setCheckingUsername(true);
    try {
      const available = await checkUsernameAvailability(handle);
      setUsernameStatus(available ? 'Username is available' : 'That username is already taken');
    } catch {
      setUsernameStatus('Could not check username. It will be checked when you register.');
    } finally {
      setCheckingUsername(false);
    }
  };

  if (!fontsLoaded && !fontError) {
    return null; // or a loading spinner
  }

  const agreedAndFilled = Boolean(
    agreed && displayName.trim() && username.trim() && email.trim() && password
  );
  const canSubmit = !busy && agreedAndFilled;
  const strength = passwordStrengthOf(password);
  const usernameTaken = usernameStatus === 'That username is already taken';
  const usernameAvailable = usernameStatus === 'Username is available';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }} edges={['top', 'bottom']}>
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
          contentContainerStyle={[styles.content, { paddingHorizontal: Math.max(gutter, 24) }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <Image
            source={require('../assets/images/icon.png')}
            style={[styles.logo, { width: logoSize, height: logoSize }]}
            resizeMode="contain"
            accessibilityLabel="Esogram"
          />

          <Text style={styles.title}>Create Account</Text>
          <Text style={styles.subtitle}>Sign up to get started with Escogram</Text>

          <View style={styles.inputBox}>
            <Ionicons name="person-outline" size={20} color="#8E8E8E" />
            <TextInput
              placeholder="Enter your full name"
              placeholderTextColor="#8E8E8E"
              value={displayName}
              onChangeText={setDisplayName}
              autoCapitalize="words"
              autoCorrect={false}
              style={styles.inputText}
            />
          </View>

          <View style={styles.inputBox}>
            <Text style={styles.atIcon}>@</Text>
            <TextInput
              placeholder="Choose a username"
              placeholderTextColor="#8E8E8E"
              value={username}
              onChangeText={(value) => { setUsername(value); setUsernameStatus(''); }}
              onEndEditing={() => checkUsername(username)}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.inputText}
            />
            {checkingUsername ? null : usernameAvailable ? (
              <Ionicons name="checkmark-circle" size={20} color="#34C759" />
            ) : usernameTaken ? (
              <Text style={styles.takenLabel}>Username taken</Text>
            ) : null}
          </View>
          {!checkingUsername && usernameStatus && !usernameTaken && !usernameAvailable ? (
            <Text style={styles.usernameStatus}>{usernameStatus}</Text>
          ) : null}

          <View style={styles.inputBox}>
            <Ionicons name="mail-outline" size={20} color="#8E8E8E" />
            <TextInput
              placeholder="Enter your email"
              placeholderTextColor="#8E8E8E"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.inputText}
            />
          </View>

          <View style={styles.inputBox}>
            <Ionicons name="lock-closed-outline" size={20} color="#8E8E8E" />
            <TextInput
              placeholder="Create a password"
              placeholderTextColor="#8E8E8E"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.inputText}
            />
            <TouchableOpacity
              onPress={() => setShowPassword((shown) => !shown)}
              style={styles.showButton}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}>
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={20}
                color="#8E8E8E"
              />
            </TouchableOpacity>
          </View>

          {password ? (
            <View style={styles.strengthWrap}>
              <View style={styles.strengthTrack}>
                <View
                  style={[
                    styles.strengthFill,
                    { width: `${strength.percent}%`, backgroundColor: strength.color },
                  ]}
                />
              </View>
              <Text style={[styles.strengthLabel, { color: strength.color }]}>
                {strength.label}
              </Text>
            </View>
          ) : null}

          <View style={styles.termsRow}>
            <TouchableOpacity
              onPress={() => setAgreed((value) => !value)}
              style={[styles.checkbox, agreed && styles.checkboxChecked]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: agreed }}>
              {agreed ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
            </TouchableOpacity>
            <Text style={styles.termsText}>
              I agree to{' '}
              <Text style={styles.link} onPress={() => void Linking.openURL(TERMS_URL)}>
                Terms
              </Text>
              {' '}and{' '}
              <Text style={styles.link} onPress={() => void Linking.openURL(PRIVACY_URL)}>
                Privacy Policy
              </Text>
            </Text>
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <TouchableOpacity
            style={[styles.primaryButton, !canSubmit && styles.primaryButtonDisabled]}
            onPress={handleCreate}
            disabled={!canSubmit}>
            <Text style={styles.primaryLabel}>
              {busy ? 'Creating account...' : 'Sign Up'}
            </Text>
          </TouchableOpacity>

          <View style={styles.orRow}>
            <View style={styles.orLine} />
            <Text style={styles.orText}>OR</Text>
            <View style={styles.orLine} />
          </View>

          <TouchableOpacity
            style={styles.googleRow}
            onPress={() => setFacebookNote('Google sign-up is coming soon.')}>
            <Text style={styles.googleG}>G</Text>
            <Text style={styles.googleLabel}>Continue with Google</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.facebookRow}
            onPress={() => setFacebookNote(t.login.facebookSoon)}>
            <View style={styles.facebookBadge}>
              <Text style={styles.facebookBadgeText}>f</Text>
            </View>
            <Text style={styles.facebookLabel}>Continue with Facebook</Text>
          </TouchableOpacity>
          {facebookNote ? <Text style={styles.socialNote}>{facebookNote}</Text> : null}
        </ScrollView>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Already have an account? </Text>
          <TouchableOpacity onPress={() => router.replace('/')} style={styles.footerTap}>
            <Text style={styles.footerLink}>Log in</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
};

const makeStyles = (theme) => ({
  screen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
    paddingHorizontal: 8,
  },
  iconButton: {
    width: 48,
    height: 48,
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
    marginBottom: 12,
  },
  title: {
    color: '#000000',
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    color: '#737373',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 24,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    backgroundColor: '#FAFAFA',
    borderWidth: 1,
    borderColor: '#DBDBDB',
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  inputText: {
    flex: 1,
    height: '100%',
    fontSize: 15,
    color: '#000000',
  },
  atIcon: {
    color: '#8E8E8E',
    fontSize: 18,
    fontWeight: '600',
    width: 20,
    textAlign: 'center',
  },
  takenLabel: {
    color: '#FF3B30',
    fontSize: 13,
    fontWeight: '600',
  },
  usernameStatus: {
    color: '#737373',
    fontSize: 12,
    marginTop: -6,
    marginBottom: 12,
  },
  showButton: {
    width: 32,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strengthWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: -4,
    marginBottom: 12,
  },
  strengthTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EFEFEF',
    overflow: 'hidden',
  },
  strengthFill: {
    height: '100%',
    borderRadius: 3,
  },
  strengthLabel: {
    fontSize: 12,
    fontWeight: '600',
    width: 56,
    textAlign: 'right',
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 4,
    marginBottom: 4,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#DBDBDB',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxChecked: {
    backgroundColor: '#0095F6',
    borderColor: '#0095F6',
  },
  termsText: {
    flex: 1,
    color: '#262626',
    fontSize: 13,
    lineHeight: 19,
  },
  link: {
    color: '#0095F6',
    fontWeight: '600',
  },
  error: {
    color: theme.danger,
    fontSize: 13,
    marginTop: 8,
  },
  primaryButton: {
    backgroundColor: '#0095F6',
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  primaryButtonDisabled: {
    backgroundColor: '#B2DFFC',
  },
  primaryLabel: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 22,
    marginBottom: 18,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#DBDBDB',
  },
  orText: {
    color: '#737373',
    fontSize: 13,
    fontWeight: '600',
  },
  googleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    height: 48,
    marginBottom: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DBDBDB',
    borderRadius: 12,
  },
  googleG: {
    color: '#4285F4',
    fontSize: 20,
    fontWeight: '700',
  },
  googleLabel: {
    color: '#000000',
    fontSize: 15,
    fontWeight: '600',
  },
  facebookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    height: 48,
    backgroundColor: '#1877F2',
    borderRadius: 12,
  },
  facebookBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  facebookBadgeText: {
    color: '#1877F2',
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 18,
  },
  facebookLabel: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  socialNote: {
    color: '#737373',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingBottom: 12,
  },
  footerTap: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  footerText: {
    color: '#737373',
    fontSize: 14,
  },
  footerLink: {
    color: '#0095F6',
    fontSize: 14,
    fontWeight: '700',
  },
});

export default Createaccount;
