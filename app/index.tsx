import { useEffect, useState } from 'react';
import { useIdTokenAuthRequest } from 'expo-auth-session/providers/google';
import * as AuthSession from 'expo-auth-session';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { TOUCH_TARGET, useLayout } from '@/lib/layout';
import { LanguageMenu } from '@/components/LanguageMenu';
import { EsogramLogo } from '@/components/EsogramLogo';
import {
  ApiError,
  createProfileForSignedInAccount,
  isApiConfigured,
  isEmailVerified,
  linkAccount,
  refreshEmailVerified,
  sendVerificationEmail,
  signIn,
  signInWithGoogleIdToken,
  signInWithFacebookAccessToken,
  signOut,
  fetchSessionUser,
  getTwoFactorDeviceToken,
  setTwoFactorDeviceToken,
  verifyLoginTwoFactor,
} from '@/lib/api';
import { getSecureToken } from '@/lib/secureTokens';
import { signInWithGoogleNative } from '@/lib/googleSignIn';
import { FACEBOOK_APP_ID, GOOGLE_ANDROID_CLIENT_ID, GOOGLE_WEB_CLIENT_ID, isFacebookConfigured, isFirebaseConfigured, isGoogleConfigured } from '@/lib/config';
import { isAccountDisabledError } from '@/lib/disabledApi';
import { suspendedInfoFromError } from '@/lib/suspendedApi';
import { useSuspendedStore } from '@/store/suspendedStore';
import { restoreDeletedAccountSession } from '@/lib/deletedActions';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useNotificationStore } from '@/store/notificationStore';
import { confirm } from '@/utils/confirm';
import { goReplace } from '@/utils/navigation';

WebBrowser.maybeCompleteAuthSession();

export default function App() {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const { width, gutter } = useLayout();
  const logoWidth = Math.round(Math.min(160, Math.max(112, width * 0.4)));
  const logoFont = Math.round(Math.min(44, Math.max(32, width * 0.12)));
  const router = useRouter();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{
    username?: string;
    reactivate?: string;
    cancelDeletion?: string;
  }>();
  const reactivateMode = params.reactivate === '1';
  const cancelDeletionMode = params.cancelDeletion === '1';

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
  const [profileFullName, setProfileFullName] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);
  const [facebookBusy, setFacebookBusy] = useState(false);
  // Google accepts one redirect scheme for an Android OAuth client: the client
  // id in reverse. Any other scheme (for example com.esogram.app) answers
  // "Access blocked: Esogram's request is invalid".
  const googleRedirect = (() => {
    const id = GOOGLE_ANDROID_CLIENT_ID.replace(/\.apps\.googleusercontent\.com$/, '');
    return id ? `com.googleusercontent.apps.${id}:/oauthredirect` : undefined;
  })();
  const [googleRequest, , promptGoogle] = useIdTokenAuthRequest({
    androidClientId: GOOGLE_ANDROID_CLIENT_ID || 'not-configured.apps.googleusercontent.com',
    webClientId: GOOGLE_WEB_CLIENT_ID || 'not-configured.apps.googleusercontent.com',
    selectAccount: true,
  }, googleRedirect ? { native: googleRedirect } : undefined);
  const [facebookRequest, , promptFacebook] = AuthSession.useAuthRequest({
    clientId: FACEBOOK_APP_ID || 'not-configured',
    responseType: AuthSession.ResponseType.Token,
    scopes: ['public_profile', 'email'],
    redirectUri: AuthSession.makeRedirectUri({ scheme: 'esogram' }),
  }, {
    authorizationEndpoint: 'https://www.facebook.com/v22.0/dialog/oauth',
  });
  const [checkingSession, setCheckingSession] = useState(true);
  // Shown when the Worker answers `two_factor_required` after a good password.
  const [twoFactorPrompt, setTwoFactorPrompt] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');

  // A device that passed the code before keeps its token across restarts.
  useEffect(() => {
    void getSecureToken('twoFactorDevice').then((token) => {
      if (token && !getTwoFactorDeviceToken()) setTwoFactorDeviceToken(token);
    });
  }, []);

  // /login?username=alex_travels&reactivate=1 pre-fills the hande from the
  // deactivated page. The password is never pre-filled.
  useEffect(() => {
    if (typeof params.username !== 'string' || !params.username) return;
    setIdentifier(params.username.replace(/^@/, ''));
  }, [params.username]);

  // A deep link with only ?reactivate=1 still knows the account from the store.
  useEffect(() => {
    if (!reactivateMode && !cancelDeletionMode) return;
    const saved = useAccountDeleteStore.getState().info;
    if (saved?.username) setIdentifier(saved.username);
  }, [cancelDeletionMode, reactivateMode]);

  /**
   * A 403 from sign-in or session restore opens the full-screen suspended page.
   * The root guard would also catch it, but routing here removes the login form
   * at once instead of leaving it under a cover.
   */
  const openDisabledPage = (err: unknown, handle: string): boolean => {
    if (!isAccountDisabledError(err)) return false;
    useSuspendedStore.getState().setSuspended(suspendedInfoFromError(err, handle));
    router.replace('/account/suspended' as never);
    return true;
  };

  // Restore an existing Firebase session before showing the login form.
  // This keeps users signed in across force-closes and device restarts.
  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      if (!isApiConfigured || !isFirebaseConfigured) {
        if (active) setCheckingSession(false);
        return;
      }
      try {
        const profile = await fetchSessionUser();
        if (active && profile) router.replace('/home');
      } catch (err) {
        // A temporary network/server failure must not erase the saved Firebase session.
        // A 403 disabled/suspended account is not temporary: open the reason page.
        openDisabledPage(err, 'this account');
        if (err instanceof ApiError && err.code === 'two_factor_required') {
          setTwoFactorPrompt(true);
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    };
    void restoreSession();
    return () => {
      active = false;
    };
    // openDisabledPage only calls stable store methods and router.replace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  const onGoogleLoginPress = async () => {
    if (busy || googleBusy) return;
    setError('');
    if (!isGoogleConfigured) {
      setError('Google sign-in needs the Android and Web OAuth client IDs to be configured for Esogram.');
      return;
    }
    setGoogleBusy(true);
    try {
      let idToken: string | undefined;
      if (Platform.OS === 'web') {
        // The browser keeps the expo-auth-session flow.
        if (!googleRequest) {
          setError('Google sign-in is still loading. Try again in a moment.');
          return;
        }
        const result = await promptGoogle();
        if (result.type !== 'success') return;
        idToken = result.authentication?.idToken ?? result.params?.id_token;
      } else {
        // Android and iOS use the native Google sheet. Its token carries the
        // Web client in the audience, which is what Firebase accepts.
        const outcome = await signInWithGoogleNative();
        if (outcome.status === 'cancelled') return;
        if (outcome.status === 'failed') {
          setError(outcome.message);
          return;
        }
        idToken = outcome.idToken;
      }
      if (!idToken) throw new Error('Google did not return an ID token.');
      const signedIn = await signInWithGoogleIdToken(idToken);
      if (signedIn.profile) {
        router.replace('/home');
      } else {
        setProfileFullName(signedIn.displayName);
        setVerified(true);
        setLinking(true);
        setNotice('Choose a username and confirm your full name, or link your existing account.');
      }
    } catch (err) {
      if (openDisabledPage(err, identifier.trim() || 'this account')) return;
      setError(err instanceof ApiError ? err.message : (err instanceof Error ? err.message : 'Google sign-in failed.'));
    } finally {
      setGoogleBusy(false);
    }
  };

  const onFacebookLoginPress = async () => {
    if (busy || facebookBusy) return;
    setError('');
    if (!isFacebookConfigured) {
      setError('Facebook sign-in is not configured yet. Add the Meta Facebook App ID to the Esogram Android build configuration.');
      return;
    }
    if (!facebookRequest) {
      setError('Facebook sign-in is still loading. Try again in a moment.');
      return;
    }
    setFacebookBusy(true);
    try {
      const result = await promptFacebook();
      if (result.type !== 'success') return;
      const accessToken = result.authentication?.accessToken ?? result.params?.access_token;
      if (!accessToken) throw new Error('Facebook did not return an access token. Check the Meta OAuth redirect settings.');
      const signedIn = await signInWithFacebookAccessToken(accessToken);
      if (signedIn.profile) {
        router.replace('/home');
      } else {
        setProfileFullName(signedIn.displayName);
        setVerified(true);
        setLinking(true);
        setNotice('Choose a username and confirm your full name, or link your existing account.');
      }
    } catch (err) {
      if (openDisabledPage(err, identifier.trim() || 'this account')) return;
      setError(err instanceof ApiError ? err.message : (err instanceof Error ? err.message : 'Facebook sign-in failed.'));
    } finally {
      setFacebookBusy(false);
    }
  };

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

  /**
   * The last half of the deactivated/deleted login. It runs after Firebase (or
   * the offline preview) says the details are good.
   */
  const finishDeletionLogin = async (): Promise<void> => {
    const store = useAccountDeleteStore.getState();
    const saved = store.info;
    if (!saved) {
      router.replace('/home');
      return;
    }
    if (identifier.trim().replace(/^@/, '').toLowerCase() !== saved.username.toLowerCase()) {
      setError(`The account on this device is @${saved.username}.`);
      return;
    }

    // The deleted page's alert, exactly as the brief describes.
    if (cancelDeletionMode || saved.status === 'pending_deletion') {
      const cancel = await confirm({
        title: 'Cancel Deletion?',
        message: `@${saved.username} will come back with its posts, followers, saved posts and archive. Permanent deletion is cancelled.`,
        confirmLabel: 'Cancel Deletion',
        cancelLabel: 'Keep Deletion',
        destructive: false,
      });
      if (!cancel) {
        await signOut().catch(() => {});
        goReplace('/account/deleted');
        return;
      }
    }

    const result = await store.reactivate(saved.username, password);
    if (!result.ok) {
      setError(result.message);
      if (saved.status === 'deleted') goReplace('/account/deleted');
      return;
    }

    const restored = await restoreDeletedAccountSession(saved);
    if (!restored) {
      setError('The account is restored, but this device has reached its account limit.');
      await signOut().catch(() => {});
      goReplace('/login');
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    useNotificationStore.getState().flash(
      saved.status === 'pending_deletion'
        ? 'Deletion cancelled. Welcome back!'
        : 'Account reactivated! Welcome back!'
    );
    router.replace('/feed');
  };

  const onLoginPress = async () => {
    if (busy) return;
    setError('');

    // The reactivate/cancel link needs a username and password even in the
    // offline preview, otherwise it could not prove who is coming back.
    if (reactivateMode || cancelDeletionMode) {
      if (!identifier.trim()) {
        setError('Enter your username.');
        return;
      }
      if (password.length < 4) {
        setError('Enter your password.');
        return;
      }
    }

    // Without a Worker there is nothing to authenticate against; keep the
    // offline preview usable instead of blocking it behind a dead button.
    if (!isApiConfigured) {
      if (reactivateMode || cancelDeletionMode) {
        await finishDeletionLogin();
        return;
      }
      router.navigate('/home');
      return;
    }
    if (!isFirebaseConfigured) {
      // Expo Go often has no Firebase keys. The account pages are local and
      // still need to demonstrate reactivation, so finish the local flow.
      if (reactivateMode || cancelDeletionMode) {
        await finishDeletionLogin();
        return;
      }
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
      if (reactivateMode || cancelDeletionMode) {
        await finishDeletionLogin();
        return;
      }
      router.replace('/home');
    } catch (err) {
      if (openDisabledPage(err, identifier.trim() || 'this account')) {
        // The disabled page owns the next actions: appeal, learn or log out.
        return;
      }
      if (err instanceof ApiError && err.code === 'profile_missing') {
        // The Firebase session stays (see lib/api.ts signIn), so the link form
        // below can use its token.
        setError('');
        setNotice('');
        setVerified(isEmailVerified());
        setLinking(true);
      } else if (err instanceof ApiError && err.code === 'two_factor_required') {
        setError('');
        setTwoFactorCode('');
        setTwoFactorPrompt(true);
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

  /** Second step of a login: the Worker trusts this device only after a code. */
  const onTwoFactorPress = async () => {
    if (busy) return;
    setError('');
    const code = twoFactorCode.trim();
    if (code.length < 6) {
      setError('Enter the 6-digit code from your authenticator app, or one spare code.');
      return;
    }
    setBusy(true);
    try {
      await verifyLoginTwoFactor(code);
      setTwoFactorPrompt(false);
      setTwoFactorCode('');
      const profile = await fetchSessionUser();
      if (!profile) {
        setError('Signed in, but this account has no profile yet.');
        return;
      }
      router.replace('/home');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not check the code.');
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
      } else if (err instanceof ApiError && err.code === 'already_registered') {
        // This sign-in already owns a profile row; /api/me will find it now.
        router.replace('/home');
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
    if (!profileFullName.trim()) {
      setError('Enter your full name.');
      return;
    }
    if (!username) {
      setError(t.login.linkMissing);
      return;
    }

    setBusy(true);
    try {
      await createProfileForSignedInAccount(username, profileFullName.trim());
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

  if (checkingSession) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={theme.accent} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.languageBar}>
        <LanguageMenu />
      </View>

      <ScrollView
        style={styles.scrollBody}
        contentContainerStyle={[styles.body, { paddingHorizontal: gutter }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.logo}>
          <EsogramLogo
            markWidth={logoWidth}
            fontSize={logoFont}
            tone="dark"
            stacked
          />
        </View>

        <Text style={styles.title}>Welcome back</Text>
        <Text style={styles.subtitle}>Log in to continue to Escogram</Text>

        <View style={styles.field}>
          <Ionicons name="person-outline" size={20} color="#8E8E8E" />
          <TextInput
            placeholder="Enter your username"
            placeholderTextColor="#8E8E8E"
            value={identifier}
            onChangeText={setIdentifier}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.fieldInput}
          />
        </View>

        <View style={styles.field}>
          <Ionicons name="lock-closed-outline" size={20} color="#8E8E8E" />
          <TextInput
            placeholder="Enter your password"
            placeholderTextColor="#8E8E8E"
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

        <TouchableOpacity onPress={onForgotPasswordPress} style={styles.forgot}>
          <Text style={styles.forgotLabel}>Forgot password?</Text>
        </TouchableOpacity>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {twoFactorPrompt ? (
          <View style={styles.linkPanel}>
            <Text style={styles.linkNotice}>{t.login.twoFactorNotice}</Text>
            <TextInput
              placeholder={t.login.twoFactorPlaceholder}
              placeholderTextColor={theme.textMuted}
              value={twoFactorCode}
              onChangeText={setTwoFactorCode}
              autoCapitalize="characters"
              autoCorrect={false}
              onSubmitEditing={onTwoFactorPress}
              style={styles.linkInput}
            />
            <TouchableOpacity onPress={onTwoFactorPress} disabled={busy} style={styles.loginButton}>
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.loginLabel}>{t.login.twoFactorSubmit}</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setTwoFactorPrompt(false);
                setTwoFactorCode('');
                void signOut().catch(() => {});
              }}
              disabled={busy}
              style={styles.linkTap}>
              <Text style={styles.linkCancel}>{t.login.twoFactorBack}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {linking ? (
          <View style={styles.linkPanel}>
            <Text style={styles.linkNotice}>{t.login.noProfile}</Text>
            <TextInput
              placeholder="Full name (required)"
              placeholderTextColor={theme.textMuted}
              value={profileFullName}
              onChangeText={setProfileFullName}
              autoCapitalize="words"
              style={styles.linkInput}
            />
            <TextInput
              placeholder={t.createAccount.usernamePlaceholder}
              placeholderTextColor={theme.textMuted}
              value={oldUsername}
              onChangeText={setOldUsername}
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={onCreateProfilePress}
              style={styles.linkInput}
            />
            <TouchableOpacity onPress={onCreateProfilePress} disabled={busy} style={styles.loginButton}>
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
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
                <TouchableOpacity onPress={onCheckVerified} disabled={busy} style={styles.linkTap}>
                  <Text style={styles.linkAction}>{t.login.linkVerifyDone}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity onPress={onLinkPress} disabled={busy} style={styles.loginButton}>
                <Text style={styles.loginLabel}>{t.login.linkAction}</Text>
              </TouchableOpacity>
            )}
            {notice ? <Text style={styles.linkNotice}>{notice}</Text> : null}
            <TouchableOpacity onPress={onCancelLink} disabled={busy} style={styles.linkTap}>
              <Text style={styles.linkCancel}>{t.login.linkCancel}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <TouchableOpacity
          style={[styles.loginButton, busy && styles.loginButtonBusy]}
          onPress={onLoginPress}
          disabled={busy}>
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.loginLabel}>Log In</Text>
          )}
        </TouchableOpacity>

        <View style={styles.orRow}>
          <View style={styles.orLine} />
          <Text style={styles.orText}>OR</Text>
          <View style={styles.orLine} />
        </View>

        <TouchableOpacity
          style={styles.googleRow}
          onPress={onGoogleLoginPress}
          disabled={busy || googleBusy}>
          {googleBusy ? (
            <ActivityIndicator color="#000000" />
          ) : (
            <Text style={styles.googleG}>G</Text>
          )}
          <Text style={styles.googleLabel}>Continue with Google</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.facebookRow}
          onPress={onFacebookLoginPress}
          disabled={busy || facebookBusy}>
          {facebookBusy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <View style={styles.facebookBadge}>
              <Text style={styles.facebookBadgeText}>f</Text>
            </View>
          )}
          <Text style={styles.facebookLabel}>Continue with Facebook</Text>
        </TouchableOpacity>
      </ScrollView>

      <View style={styles.footer}>
        <Text style={styles.footerText}>Don't have an account? </Text>
        <TouchableOpacity onPress={onCreateAccountPress} style={styles.footerTap}>
          <Text style={styles.footerLink}>Sign up</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (theme: ReturnType<typeof useTheme>) =>
  StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  languageBar: {
    alignItems: 'center',
    paddingTop: 12,
  },
  scrollBody: {
    flex: 1,
  },
  body: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 16,
  },
  logo: {
    alignSelf: 'center',
    marginBottom: 20,
  },
  title: {
    color: '#000000',
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    color: '#737373',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 28,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FAFAFA',
    borderWidth: 1,
    borderColor: '#DBDBDB',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
    marginBottom: 12,
  },
  fieldInput: {
    flex: 1,
    height: '100%',
    fontSize: 15,
    color: '#000000',
  },
  showButton: {
    width: 32,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {
    color: theme.danger,
    fontSize: 13,
    marginBottom: 10,
  },
  forgot: {
    alignSelf: 'flex-end',
    marginBottom: 16,
    minHeight: 32,
    justifyContent: 'center',
  },
  forgotLabel: {
    color: '#0095F6',
    fontSize: 14,
    fontWeight: '500',
  },
  loginButton: {
    backgroundColor: '#0095F6',
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  loginButtonBusy: {
    opacity: 0.6,
  },
  loginLabel: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
  },
  linkPanel: {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    padding: 14,
    backgroundColor: theme.elevated,
    marginTop: 4,
    marginBottom: 4,
    gap: 10,
  },
  linkNotice: {
    fontSize: 13,
    color: theme.text,
    lineHeight: 18,
  },
  linkInput: {
    backgroundColor: theme.elevated,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 48,
    fontSize: 15,
    color: theme.text,
  },
  linkTap: {
    minHeight: 48,
    justifyContent: 'center',
  },
  linkAction: {
    color: '#0095F6',
    fontWeight: '600',
    textAlign: 'center',
  },
  linkCancel: {
    color: '#737373',
    fontWeight: '600',
    fontSize: 13,
    textAlign: 'center',
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 24,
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
