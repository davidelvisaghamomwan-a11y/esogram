import { useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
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
import { type } from '@/lib/typography';
import { LanguageMenu } from '@/components/LanguageMenu';
import { EsogramLogo } from '@/components/EsogramLogo';
import {
  ApiError,
  type UserProfile,
  beginLoginTwoFactor,
  createProfileForSignedInAccount,
  isApiConfigured,
  isEmailVerified,
  linkAccount,
  refreshEmailVerified,
  sendVerificationEmail,
  signIn,
  signInWithGoogleIdToken,
  beginGoogleRedirectSignIn,
  beginFacebookRedirectSignIn,
  completeGoogleRedirectSignIn,
  signInWithFacebookAccessToken,
  signOut,
  fetchSessionUser,
  getTwoFactorDeviceToken,
  setTwoFactorDeviceToken,
  verifyLoginTwoFactor,
} from '@/lib/api';
import { getSecureToken } from '@/lib/secureTokens';
import { signInWithGoogleNative } from '@/lib/googleSignIn';
import { isFacebookConfigured, isFirebaseConfigured, isGoogleConfigured } from '@/lib/config';
import {
  facebookAccessTokenFromResult,
  facebookAuthErrorMessage,
  useFacebookAuthRequest,
} from '@/lib/facebookAuth';
import { isAccountDisabledError } from '@/lib/disabledApi';
import { suspendedInfoFromError } from '@/lib/suspendedApi';
import { useSuspendedStore } from '@/store/suspendedStore';
import { restoreDeletedAccountSession } from '@/lib/deletedActions';
import { captureActiveAccountAuth, rememberAccountProfile } from '@/store/accountStore';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useNotificationStore } from '@/store/notificationStore';
import { confirm } from '@/utils/confirm';
import { goReplace } from '@/utils/navigation';
import { restoreAndroidHome } from '@/lib/androidHomeLaunch';
import { auth } from '@/lib/firebase';
import { dobProblem, isoFromParts, partsFromISO, type DobParts } from '@/lib/dob';
import { DateOfBirthField } from '@/components/profile/DateOfBirthField';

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
    add?: string;
  }>();
  const reactivateMode = params.reactivate === '1';
  const cancelDeletionMode = params.cancelDeletion === '1';
  const addMode = params.add === '1';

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
  const [profileSurname, setProfileSurname] = useState('');
  const [profileFirstName, setProfileFirstName] = useState('');
  const [profileDob, setProfileDob] = useState<DobParts>(partsFromISO(''));
  const [profileGender, setProfileGender] = useState('Prefer not to say');
  const [googleBusy, setGoogleBusy] = useState(false);
  const [facebookBusy, setFacebookBusy] = useState(false);
  const [facebookRequest, , promptFacebook] = useFacebookAuthRequest();
  const [checkingSession, setCheckingSession] = useState(true);
  // Shown when the Worker answers `two_factor_required` after a good password.
  const [twoFactorPrompt, setTwoFactorPrompt] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [twoFactorMethod, setTwoFactorMethod] = useState<'authenticator' | 'sms' | 'whatsapp' | null>(null);
  const [twoFactorPhone, setTwoFactorPhone] = useState<string | null>(null);
  const [twoFactorNote, setTwoFactorNote] = useState('');
  const [twoFactorSending, setTwoFactorSending] = useState(false);

  // A device that passed the code before keeps its token across restarts.
  useEffect(() => {
    void getSecureToken('twoFactorDevice').then((token) => {
      if (token && !getTwoFactorDeviceToken()) setTwoFactorDeviceToken(token);
    });
  }, []);

  // Ask the Worker which second step this account uses. An SMS or WhatsApp
  // account gets a fresh code at once; the authenticator needs no send.
  useEffect(() => {
    if (!twoFactorPrompt) return;
    let alive = true;
    setTwoFactorMethod(null);
    setTwoFactorPhone(null);
    setTwoFactorNote('');
    void beginLoginTwoFactor().then((info) => {
      if (!alive || !info) return;
      if (info.message) {
        setError(info.message);
        return;
      }
      setTwoFactorMethod(info.method);
      setTwoFactorPhone(info.phone);
      if (info.method !== 'authenticator') {
        const channel = info.method === 'sms' ? 'SMS' : 'WhatsApp';
        setTwoFactorNote(
          info.sent
            ? `We sent a 6-digit code by ${channel}${info.phone ? ` to ${info.phone}` : ''}. You can also enter one spare code.`
            : `Enter the 6-digit code sent by ${channel}. You can also enter one spare code.`
        );
      }
    });
    return () => {
      alive = false;
    };
  }, [twoFactorPrompt]);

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
      // Add account keeps the current session and shows the login form so a
      // second account can sign in on this device.
      if (addMode) {
        if (active) setCheckingSession(false);
        return;
      }
      if (!isApiConfigured || !isFirebaseConfigured) {
        if (active) setCheckingSession(false);
        return;
      }
      try {
        // Returning Firebase sessions go straight to Home. Home independently
        // verifies the Worker session and hydrates cached feed content; a
        // network round-trip must not hold the user on the login screen.
        if (!reactivateMode && !cancelDeletionMode && auth) {
          await auth.authStateReady().catch(() => {});
          // A browser redirect reloads the page after Google authentication.
          // Consume that result before the generic session-restoration shortcut,
          // otherwise a first-time Google user can be sent to Home without a profile.
          if (Platform.OS === 'web') {
            const redirected = await completeGoogleRedirectSignIn();
            if (!active) return;
            if (redirected) {
              if (redirected.profile) {
                router.replace('/home');
              } else {
                router.replace({
                  pathname: '/finish-signup',
                  params: { name: redirected.displayName },
                });
              }
              return;
            }
          }
          if (active && auth.currentUser) {
            const needsEmailVerification =
              auth.currentUser.providerData.some((provider) => provider.providerId === 'password') &&
              !auth.currentUser.emailVerified;
            // The Worker confirms email and the second factor, so a local
            // Firebase session alone is not enough to open Home.
            let profile: Awaited<ReturnType<typeof fetchSessionUser>> = null;
            try {
              profile = await fetchSessionUser();
            } catch (err) {
              if (!active) return;
              if (openDisabledPage(err, auth.currentUser.email ?? 'this account')) return;
              if (err instanceof ApiError && (err.code === 'two_factor_required' || err.code === 'account_disabled' || err.code === 'session_required')) throw err;
              profile = null;
            }
            if (!active) return;
            if (needsEmailVerification) {
              // The Worker confirms the email by code, so its flag is the truth.
              router.replace(profile?.emailVerified ? '/home' : '/verify-email');
              return;
            }
            router.replace('/home');
            return;
          }
        }
        const profile = await (Platform.OS === 'android' && !reactivateMode && !cancelDeletionMode
          ? restoreAndroidHome(fetchSessionUser, () => active)
          : fetchSessionUser());
        if (active && profile) router.replace('/home');
      } catch (err) {
        // A temporary network/server failure must not erase the saved Firebase session.
        // A 403 disabled/suspended account is not temporary: open the reason page.
        if (!active) return;
        if (openDisabledPage(err, 'this account')) return;
        if (err instanceof ApiError && err.code === 'two_factor_required') {
          setTwoFactorPrompt(true);
        } else if (err instanceof ApiError && err.code !== 'session_required' && err.code !== 'no_api') {
          setError(err.message);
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
  }, [router, reactivateMode, cancelDeletionMode, addMode]);

  const onGoogleLoginPress = async () => {
    if (busy || googleBusy || facebookBusy) return;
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
      let signedIn: Awaited<ReturnType<typeof signInWithGoogleIdToken>>;
      if (Platform.OS === 'web') {
        // Full-page redirect avoids blocked or orphaned Firebase popups on
        // mobile browsers. The result is completed by restoreSession on return.
        await beginGoogleRedirectSignIn();
        return;
      } else {
        // Android and iOS use the native Google sheet. Its token carries the
        // Web client in the audience, which is what Firebase accepts.
        const outcome = await signInWithGoogleNative();
        if (outcome.status === 'cancelled') return;
        if (outcome.status === 'failed') {
          setError(outcome.message);
          return;
        }
        if (!outcome.idToken) throw new Error('Google did not return an ID token.');
        signedIn = await signInWithGoogleIdToken(outcome.idToken);
      }
      if (signedIn.profile) {
        await rememberAccountProfile(signedIn.profile).catch(() => false);
        router.replace('/home');
      } else {
        // A new Google account has no username and no date of birth. Both are
        // required, so the app opens the finish page instead of the feed.
        router.replace({
          pathname: '/finish-signup',
          params: { name: signedIn.displayName },
        });
      }
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request')) return;
      if (openDisabledPage(err, identifier.trim() || 'this account')) return;
      setError(err instanceof ApiError ? err.message : (err instanceof Error ? err.message : 'Google sign-in failed.'));
    } finally {
      setGoogleBusy(false);
    }
  };

  const onFacebookLoginPress = async () => {
    if (busy || googleBusy || facebookBusy) return;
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
        if (openDisabledPage(err, identifier.trim() || 'this account')) return;
        setError(err instanceof ApiError ? err.message : (err instanceof Error ? err.message : 'Facebook sign-in failed.'));
      } finally {
        setFacebookBusy(false);
      }
      return;
    }
    if (!isFacebookConfigured) {
      setError('Facebook sign-in is not configured yet. Add the Facebook App ID to the Esogram Android build configuration.');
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
        router.replace('/home');
      } else {
        // A new Facebook account has no username and no date of birth. Both are
        // required, so the app opens the finish page instead of the feed.
        router.replace({
          pathname: '/finish-signup',
          params: { name: signedIn.displayName },
        });
      }
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request')) return;
      if (openDisabledPage(err, identifier.trim() || 'this account')) return;
      if (err instanceof ApiError && err.code === 'two_factor_required') {
        setError('');
        setTwoFactorCode('');
        setTwoFactorPrompt(true);
        return;
      }
      setError(err instanceof ApiError ? err.message : (err instanceof Error ? err.message : 'Facebook sign-in failed.'));
    } finally {
      setFacebookBusy(false);
    }
  };

  const onCreateAccountPress = () => {
    router.navigate('/createaccount');
  };

  const onForgotPasswordPress = () => {
    router.navigate(
      identifier.trim()
        ? { pathname: '/forgot-password', params: { email: identifier.trim() } }
        : '/forgot-password'
    );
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
      await captureActiveAccountAuth();
      const profile = await signIn(identifier.trim(), password);
      if (reactivateMode || cancelDeletionMode) {
        await finishDeletionLogin();
        return;
      }
      // Every successful login keeps its own real Firebase session for Switch account.
      const remembered = await rememberAccountProfile(profile);
      if (!remembered && addMode) {
        await signOut().catch(() => {});
        setError('This device cannot add another account. Remove one in Switch account first.');
        return;
      }
      router.replace('/home');
    } catch (err) {
      if (openDisabledPage(err, identifier.trim() || 'this account')) {
        // The disabled page owns the next actions: appeal, learn or log out.
        return;
      }
      if (err instanceof ApiError && err.code === 'email_not_verified') {
        router.replace({ pathname: '/verify-email', params: { email: auth?.currentUser?.email ?? identifier.trim() } });
      } else if (err instanceof ApiError && err.code === 'profile_missing') {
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

  /** Sends a fresh SMS or WhatsApp code from the login prompt. */
  const onResendTwoFactor = async () => {
    if (twoFactorSending || busy) return;
    setError('');
    setTwoFactorSending(true);
    const info = await beginLoginTwoFactor();
    setTwoFactorSending(false);
    if (info?.message) {
      setError(info.message);
      return;
    }
    if (!info || info.method === 'authenticator') return;
    const channel = info.method === 'sms' ? 'SMS' : 'WhatsApp';
    setTwoFactorMethod(info.method);
    setTwoFactorPhone(info.phone);
    setTwoFactorNote(`We sent a new 6-digit code by ${channel}${info.phone ? ` to ${info.phone}` : ''}. You can also enter one spare code.`);
  };

  /** Second step of a login: the Worker trusts this device only after a code. */
  const onTwoFactorPress = async () => {
    if (busy) return;
    setError('');
    const code = twoFactorCode.trim();
    if (code.length < 6) {
      setError('Enter the 6-digit code, or one spare code.');
      return;
    }
    setBusy(true);
    try {
      await verifyLoginTwoFactor(code);
      setTwoFactorPrompt(false);
      setTwoFactorCode('');
      setTwoFactorMethod(null);
      setTwoFactorPhone(null);
      setTwoFactorNote('');
      const profile = await fetchSessionUser();
      if (!profile) {
        setError('Signed in, but this account has no profile yet.');
        return;
      }
      const remembered = await rememberAccountProfile(profile);
      if (!remembered && addMode) {
        await signOut().catch(() => {});
        setError('This device cannot add another account. Remove one in Switch account first.');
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
    if (!profileSurname.trim()) {
      setError('Enter your surname.');
      return;
    }
    if (!profileFirstName.trim()) {
      setError('Enter your name.');
      return;
    }
    const fullName = `${profileFirstName.trim()} ${profileSurname.trim()}`;
    if (!username) {
      setError(t.login.linkMissing);
      return;
    }
    const birthDate = isoFromParts(profileDob);
    const dateProblem = dobProblem(birthDate);
    if (dateProblem) {
      setError(dateProblem);
      return;
    }

    setBusy(true);
    try {
      await createProfileForSignedInAccount(username, fullName, birthDate, profileGender);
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
    // Keep the launch screen blank while the saved session resolves. Signed-in
    // users go straight to Home without a loading spinner.
    return <SafeAreaView style={styles.screen} edges={['top', 'bottom']} />;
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
            tone={theme.isDark ? 'light' : 'dark'}
            stacked
          />
        </View>

        {!twoFactorPrompt && !linking ? (
          <>
            <View style={styles.field}>
              <TextInput
                placeholder={t.login.username}
                placeholderTextColor={theme.textMuted}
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
                placeholderTextColor={theme.textMuted}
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
                accessibilityRole="button">
                <Text style={styles.showLabel}>
                  {showPassword ? t.login.hide : t.login.show}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {twoFactorPrompt ? (
          <View style={styles.linkPanel}>
            <Text style={styles.linkNotice}>
              {twoFactorMethod === 'sms' || twoFactorMethod === 'whatsapp'
                ? (twoFactorNote || `Enter the 6-digit code sent by ${twoFactorMethod === 'sms' ? 'SMS' : 'WhatsApp'}${twoFactorPhone ? ` to ${twoFactorPhone}` : ''}. You can also enter one spare code.`)
                : t.login.twoFactorNotice}
            </Text>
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
            {twoFactorMethod === 'sms' || twoFactorMethod === 'whatsapp' ? (
              <TouchableOpacity
                onPress={() => void onResendTwoFactor()}
                disabled={busy || twoFactorSending}
                style={styles.linkTap}>
                <Text style={styles.linkNotice}>{twoFactorSending ? 'Sending…' : 'Send a new code'}</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={onTwoFactorPress} disabled={busy} style={styles.loginButton}>
              {busy ? (
                <ActivityIndicator color={theme.onAccent} />
              ) : (
                <Text style={[styles.loginLabel, type.button]}>{t.login.twoFactorSubmit}</Text>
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
            <View style={styles.linkNameRow}>
              <TextInput
                placeholder="Surname"
                placeholderTextColor={theme.textMuted}
                value={profileSurname}
                onChangeText={setProfileSurname}
                autoCapitalize="words"
                textContentType="familyName"
                autoComplete="family-name"
                accessibilityLabel="Surname"
                style={[styles.linkInput, styles.linkNameField]}
              />
              <TextInput
                placeholder="Name"
                placeholderTextColor={theme.textMuted}
                value={profileFirstName}
                onChangeText={setProfileFirstName}
                autoCapitalize="words"
                textContentType="givenName"
                autoComplete="given-name"
                accessibilityLabel="Name"
                style={[styles.linkInput, styles.linkNameField]}
              />
            </View>
            <DateOfBirthField
              value={profileDob}
              onChange={(next) => {
                setProfileDob(next);
                setError('');
              }}
              hint="Only you can see this. You must be 13 or older."
            />
            <View style={styles.genderRow}>
              {['Male', 'Female', 'Prefer not to say'].map((option) => {
                const active = profileGender === option;
                return (
                  <TouchableOpacity
                    key={option}
                    onPress={() => setProfileGender(option)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.genderChip,
                      { borderColor: active ? theme.text : theme.border, backgroundColor: active ? theme.text : theme.background },
                    ]}>
                    <Text style={[styles.genderChipText, { color: active ? theme.background : theme.text }]}>{option}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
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
                <ActivityIndicator color={theme.onAccent} />
              ) : (
                <Text style={[styles.loginLabel, type.button]}>{t.createAccount.next}</Text>
              )}
            </TouchableOpacity>
            {!verified ? (
              <>
                <Text style={styles.linkNotice}>{t.login.linkVerifyNeeded}</Text>
                <TouchableOpacity onPress={onSendVerify} disabled={busy} style={styles.loginButton}>
                  <Text style={[styles.loginLabel, type.button]}>{t.login.linkVerifySend}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={onCheckVerified} disabled={busy} style={styles.linkTap}>
                  <Text style={styles.linkAction}>{t.login.linkVerifyDone}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity onPress={onLinkPress} disabled={busy} style={styles.loginButton}>
                <Text style={[styles.loginLabel, type.button]}>{t.login.linkAction}</Text>
              </TouchableOpacity>
            )}
            {notice ? <Text style={styles.linkNotice}>{notice}</Text> : null}
            <TouchableOpacity onPress={onCancelLink} disabled={busy} style={styles.linkTap}>
              <Text style={styles.linkCancel}>{t.login.linkCancel}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {!twoFactorPrompt && !linking ? (
          <>
            <TouchableOpacity
              style={[styles.loginButton, (busy || googleBusy || facebookBusy) && styles.loginButtonBusy]}
              onPress={onLoginPress}
              disabled={busy || googleBusy || facebookBusy}>
              {busy ? (
                <ActivityIndicator color={theme.onAccent} />
              ) : (
                <Text style={[styles.loginLabel, type.button]}>{t.login.submit}</Text>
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
              style={styles.googleRow}
              onPress={onGoogleLoginPress}
              disabled={busy || googleBusy || facebookBusy}>
              {googleBusy ? (
                <ActivityIndicator color={theme.google} />
              ) : (
                <Text style={[styles.googleG, { color: theme.google }]}>G</Text>
              )}
              <Text style={[styles.googleLabel, type.bodyStrong]}>Continue with Google</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.facebookRow}
              onPress={onFacebookLoginPress}
              disabled={busy || googleBusy || facebookBusy}>
              {facebookBusy ? <ActivityIndicator color={theme.facebook} /> : (
                <View style={[styles.facebookBadge, { backgroundColor: theme.facebook }]}>
                  <Text style={styles.facebookBadgeText}>f</Text>
                </View>
              )}
              <Text style={[styles.facebookLabel, type.bodyStrong]}>{t.login.facebook}</Text>
            </TouchableOpacity>
          </>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Text style={styles.footerText}>{t.login.noAccount} </Text>
        <TouchableOpacity onPress={onCreateAccountPress} style={styles.footerTap}>
          <Text style={[styles.footerLink, type.bodyStrong]}>{t.login.signUp}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (theme: ReturnType<typeof useTheme>) =>
  StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.background,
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
    marginBottom: 26,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.elevated,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    paddingHorizontal: 14,
    minHeight: 48,
    marginBottom: 12,
  },
  fieldInput: {
    flex: 1,
    alignSelf: 'stretch',
    paddingVertical: 14,
    fontSize: 15,
    color: theme.text,
  },
  error: {
    color: theme.danger,
    fontSize: 13,
    marginBottom: 10,
  },
  loginButton: {
    backgroundColor: theme.accent,
    borderRadius: 8,
    minHeight: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  loginButtonBusy: {
    opacity: 0.6,
  },
  loginLabel: {
    color: theme.onAccent,
    fontWeight: '600',
    fontSize: 15,
  },
  forgot: {
    alignSelf: 'center',
    marginTop: 12,
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  forgotLabel: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '500',
  },
  linkPanel: {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    padding: 14,
    backgroundColor: theme.elevated,
    marginTop: 4,
    marginBottom: 4,
    gap: 10,
  },
  genderRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  genderChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, borderWidth: 1 },
  genderChipText: { fontSize: 14, fontWeight: '600' },
  linkNotice: {
    fontSize: 13,
    color: theme.text,
    lineHeight: 18,
  },
  linkNameRow: {
    flexDirection: 'row',
    gap: 8,
  },
  linkNameField: {
    flex: 1,
  },
  linkInput: {
    backgroundColor: theme.elevated,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: TOUCH_TARGET,
    fontSize: 15,
    color: theme.text,
  },
  showButton: {
    minWidth: TOUCH_TARGET,
    minHeight: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showLabel: {
    color: theme.textMuted,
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
    backgroundColor: theme.border,
  },
  orText: {
    color: theme.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  googleRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    minHeight: TOUCH_TARGET, marginBottom: 8, backgroundColor: theme.elevated, borderWidth: 1,
    borderColor: theme.border, borderRadius: 8,
  },
  googleG: { fontSize: 20, fontWeight: '700' },
  googleLabel: { color: theme.text, fontSize: 15, fontWeight: '600' },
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
  linkTap: {
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
  },
  linkAction: {
    color: theme.accent,
    fontWeight: '600',
    textAlign: 'center',
  },
  linkCancel: {
    color: theme.textMuted,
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
