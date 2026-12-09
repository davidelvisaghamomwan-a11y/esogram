import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLanguage } from '@/lib/i18n';
import { LanguageMenu } from '@/components/LanguageMenu';
import {
  ApiError,
  createProfileForSignedInAccount,
  isApiConfigured,
  isEmailVerified,
  linkAccount,
  refreshEmailVerified,
  sendVerificationEmail,
  signIn,
  signOut,
} from '@/lib/api';
import { isFirebaseConfigured } from '@/lib/config';

export default function App() {
  const router = useRouter();
  const { t } = useLanguage();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // A Firebase account can exist without a profile row (an old D1 account that
  // was never linked). The email is taken, so a new account cannot help; offer
  // the link step instead.
  const [linking, setLinking] = useState(false);
  const [oldUsername, setOldUsername] = useState('');
  // An old account is linked by its email, so the Firebase address must be verified.
  const [verified, setVerified] = useState(false);
  const [notice, setNotice] = useState('');
  // Facebook sign-in has no integration yet; the row says so instead of doing nothing.
  const [facebookNote, setFacebookNote] = useState('');

  const onCreateAccountPress = () => {
    router.navigate('/createaccount');
  };

  const onForgotPasswordPress = () => {
    router.navigate('/forgot-password');
  };

  // A wrong password sends the user to the "Trouble Logging In?" screen with
  // the address they tried, so the reset link is one tap away.
  const goToTroubleLogin = () => {
    router.navigate({ pathname: '/forgot-password', params: { email: identifier.trim() } });
  };

  const onLoginPress = async () => {
    if (busy) return;
    setError('');

    // Without a Worker there is nothing to authenticate against; keep the
    // offline preview usable instead of blocking it behind a dead button.
    if (!isApiConfigured) {
      router.navigate('/home');
      return;
    }
    if (!isFirebaseConfigured) {
      setError(t.login.notConfigured);
      return;
    }
    if (!identifier.trim() || !password) {
      setError(t.login.missing);
      return;
    }

    setBusy(true);
    try {
      await signIn(identifier.trim(), password);
      router.replace('/home');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'profile_missing') {
        // The Firebase session stays (see lib/api.ts signIn), so the link form
        // below can use its token.
        setError('');
        setNotice('');
        setVerified(isEmailVerified());
        setLinking(true);
      } else if (err instanceof ApiError && err.code === 'firebase_not_configured') {
        setError(t.login.notConfigured);
      } else if (err instanceof ApiError && err.status === 401) {
        setError(t.login.wrong);
        goToTroubleLogin();
      } else if (err instanceof ApiError) {
        // Preserve the actual Firebase/Worker failure instead of hiding setup
        // errors (disabled provider, invalid API key, rejected ID token, etc.)
        // behind the generic "could not reach the server" message.
        setError(err.message || t.login.failed);
      } else {
        setError(t.login.failed);
      }
    } finally {
      setBusy(false);
    }
  };

  const onLinkPress = async () => {
    if (busy) return;
    setError('');
    setNotice('');
    if (!oldUsername.trim()) {
      setError(t.login.linkMissing);
      return;
    }

    setBusy(true);
    try {
      await linkAccount(oldUsername.trim().toLowerCase());
      router.replace('/home');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'email_not_verified') {
        setVerified(false);
        setError(t.login.linkVerifyNeeded);
      } else if (err instanceof ApiError && err.code === 'email_mismatch') {
        setError(t.login.linkEmailMismatch);
      } else if (err instanceof ApiError && (err.code ?? '').includes('already_')) {
        setError(t.login.linkAlready);
      } else if (err instanceof ApiError && err.status === 404) {
        setError(t.login.linkWrong);
      } else {
        setError(t.login.failed);
      }
    } finally {
      setBusy(false);
    }
  };

  const onCreateProfilePress = async () => {
    if (busy) return;
    setError('');
    setNotice('');
    const username = oldUsername.trim().toLowerCase();
    if (!username) {
      setError(t.login.linkMissing);
      return;
    }

    setBusy(true);
    try {
      await createProfileForSignedInAccount(username, username);
      router.replace('/home');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'username_taken') {
        setError(t.createAccount.usernameTaken);
      } else if (err instanceof ApiError && err.code === 'email_taken') {
        setError(t.createAccount.emailTaken);
        setNotice(t.login.linkVerifyNeeded);
      } else if (err instanceof ApiError && err.code === 'invalid_username') {
        setError(t.createAccount.invalidUsername);
      } else if (err instanceof ApiError) {
        setError(err.message || t.createAccount.failed);
      } else {
        setError(t.createAccount.failed);
      }
    } finally {
      setBusy(false);
    }
  };

  const onSendVerify = async () => {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await sendVerificationEmail();
      setNotice(t.login.linkVerifySent);
    } catch {
      setError(t.login.failed);
    } finally {
      setBusy(false);
    }
  };

  const onCheckVerified = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await refreshEmailVerified();
      setVerified(ok);
      setError(ok ? '' : t.login.linkVerifyNeeded);
      if (ok) setNotice('');
    } finally {
      setBusy(false);
    }
  };

  const onCancelLink = async () => {
    // Drop the unused Firebase session, so the next attempt starts clean.
    await signOut();
    setLinking(false);
    setOldUsername('');
    setVerified(false);
    setNotice('');
    setError('');
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.languageBar}>
        <LanguageMenu />
      </View>

      <ScrollView
        style={styles.scrollBody}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <Image
          source={require('../assets/images/icon.png')}
          style={styles.logo}
          resizeMode="contain"
          accessibilityLabel="Esogram"
        />

        <View style={styles.field}>
          <TextInput
            placeholder={t.login.username}
            placeholderTextColor="#8E8E93"
            value={identifier}
            onChangeText={setIdentifier}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.fieldInput}
          />
        </View>

        <View style={styles.field}>
          <TextInput
            placeholder={t.login.password}
            placeholderTextColor="#8E8E93"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={onLoginPress}
            style={styles.fieldInput}
          />
          <TouchableOpacity
            onPress={() => setShowPassword((shown) => !shown)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={styles.showLabel}>
              {showPassword ? t.login.hide : t.login.show}
            </Text>
          </TouchableOpacity>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {linking ? (
          <View style={styles.linkPanel}>
            <Text style={styles.linkNotice}>{t.login.noProfile}</Text>
            <TextInput
              placeholder={t.createAccount.usernamePlaceholder}
              placeholderTextColor="#8E8E93"
              value={oldUsername}
              onChangeText={setOldUsername}
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={onCreateProfilePress}
              style={styles.linkInput}
            />
            <TouchableOpacity onPress={onCreateProfilePress} disabled={busy} style={styles.loginButton}>
              {busy ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.loginLabel}>{t.createAccount.next}</Text>
              )}
            </TouchableOpacity>
            {!verified ? (
              <>
                <Text style={styles.linkNotice}>{t.login.linkVerifyNeeded}</Text>
                <TouchableOpacity onPress={onSendVerify} disabled={busy} style={styles.loginButton}>
                  <Text style={styles.loginLabel}>{t.login.linkVerifySend}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={onCheckVerified} disabled={busy}>
                  <Text style={styles.linkAction}>{t.login.linkVerifyDone}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity onPress={onLinkPress} disabled={busy} style={styles.loginButton}>
                <Text style={styles.loginLabel}>{t.login.linkAction}</Text>
              </TouchableOpacity>
            )}
            {notice ? <Text style={styles.linkNotice}>{notice}</Text> : null}
            <TouchableOpacity onPress={onCancelLink} disabled={busy}>
              <Text style={styles.linkCancel}>{t.login.linkCancel}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <TouchableOpacity
          style={[styles.loginButton, busy && styles.loginButtonBusy]}
          onPress={onLoginPress}
          disabled={busy}>
          {busy ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.loginLabel}>{t.login.submit}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity onPress={onForgotPasswordPress} style={styles.forgot}>
          <Text style={styles.forgotLabel}>{t.login.forgot}</Text>
        </TouchableOpacity>

        <View style={styles.orRow}>
          <View style={styles.orLine} />
          <Text style={styles.orText}>{t.login.or}</Text>
          <View style={styles.orLine} />
        </View>

        <TouchableOpacity
          style={styles.facebookRow}
          onPress={() => setFacebookNote(t.login.facebookSoon)}>
          <View style={styles.facebookBadge}>
            <Text style={styles.facebookBadgeText}>f</Text>
          </View>
          <Text style={styles.facebookLabel}>{t.login.facebook}</Text>
        </TouchableOpacity>
        {facebookNote ? <Text style={styles.facebookNote}>{facebookNote}</Text> : null}
      </ScrollView>

      <View style={styles.footer}>
        <Text style={styles.footerText}>{t.login.noAccount} </Text>
        <TouchableOpacity onPress={onCreateAccountPress}>
          <Text style={styles.footerLink}>{t.login.signUp}</Text>
        </TouchableOpacity>
      </View>

      <StatusBar style="dark" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FAFAFA',
  },
  languageBar: {
    alignItems: 'center',
    paddingTop: 48,
  },
  scrollBody: {
    flex: 1,
  },
  body: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  logo: {
    width: 104,
    height: 104,
    borderRadius: 24,
    alignSelf: 'center',
    marginBottom: 40,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DBDBDB',
    borderRadius: 8,
    paddingHorizontal: 14,
    height: 48,
    marginBottom: 12,
  },
  fieldInput: {
    flex: 1,
    height: '100%',
    fontSize: 15,
    color: '#262626',
  },
  error: {
    color: '#ED4956',
    fontSize: 13,
    marginBottom: 10,
  },
  loginButton: {
    backgroundColor: '#0095F6',
    borderRadius: 8,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  loginButtonBusy: {
    opacity: 0.6,
  },
  loginLabel: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  forgot: {
    alignSelf: 'center',
    marginTop: 20,
    paddingVertical: 6,
  },
  forgotLabel: {
    color: '#262626',
    fontSize: 14,
    fontWeight: '500',
  },
  linkPanel: {
    borderWidth: 1,
    borderColor: '#DBDBDB',
    borderRadius: 8,
    padding: 14,
    backgroundColor: '#FFFFFF',
    marginTop: 4,
    marginBottom: 4,
    gap: 10,
  },
  linkNotice: {
    fontSize: 13,
    color: '#262626',
    lineHeight: 18,
  },
  linkInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DBDBDB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#262626',
  },
  showLabel: {
    color: '#8E8E93',
    fontSize: 13,
    fontWeight: '600',
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    marginTop: 28,
    marginBottom: 22,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#DBDBDB',
  },
  orText: {
    color: '#8E8E93',
    fontSize: 13,
    fontWeight: '600',
  },
  facebookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  facebookBadge: {
    width: 22,
    height: 22,
    borderRadius: 4,
    backgroundColor: '#385185',
    alignItems: 'center',
    justifyContent: 'center',
  },
  facebookBadgeText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 18,
  },
  facebookLabel: {
    color: '#385185',
    fontSize: 15,
    fontWeight: '600',
  },
  facebookNote: {
    color: '#8E8E93',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
  },
  linkAction: {
    color: '#0095F6',
    fontWeight: '600',
    textAlign: 'center',
    paddingVertical: 4,
  },
  linkCancel: {
    color: '#8E8E93',
    fontWeight: '600',
    fontSize: 13,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingBottom: 12,
  },
  footerText: {
    color: '#8E8E93',
    fontSize: 14,
  },
  footerLink: {
    color: '#0095F6',
    fontSize: 14,
    fontWeight: '600',
  },
});
