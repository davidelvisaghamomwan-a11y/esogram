import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { EsogramLogo } from '@/components/EsogramLogo';
import { auth } from '@/lib/firebase';
import { isFirebaseConfigured } from '@/lib/config';
import { checkPassword, passwordRules } from '@/lib/passwordVault';
import { useTheme } from '@/lib/theme';
import { parseAuthCallbackParams, type AuthCallbackParams } from '@/utils/authCallback';

function resetErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/expired-action-code':
      return 'This password reset link has expired. Request a new one.';
    case 'auth/invalid-action-code':
      return 'This password reset link is invalid or has already been used.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/weak-password':
      return 'The new password must have 8 characters, one number and one symbol.';
    case 'auth/network-request-failed':
      return 'Could not reach Esogram. Check your connection and try again.';
    default:
      return error instanceof Error && error.message
        ? error.message
        : 'We could not reset your password. Try again.';
  }
}

/** Finds mode/oobCode even when Firebase wraps the action link in a redirect URL. */
function findResetAction(params: AuthCallbackParams): { mode: string; code: string } {
  const queue: AuthCallbackParams[] = [params];
  const seen = new Set<string>();
  let fallbackMode = '';
  let fallbackCode = '';
  while (queue.length && seen.size < 8) {
    const current = queue.shift()!;
    const mode = String(current.mode ?? '').trim();
    const code = String(current.oobCode ?? current.code ?? '').trim();
    if (!fallbackMode && mode) fallbackMode = mode;
    if (!fallbackCode && code) fallbackCode = code;
    if (mode === 'resetPassword' && code) return { mode, code };
    for (const key of ['link', 'deep_link_id', 'continueUrl']) {
      const nested = current[key];
      if (nested && !seen.has(nested)) {
        seen.add(nested);
        queue.push(parseAuthCallbackParams(nested));
      }
    }
  }
  return { mode: fallbackMode, code: fallbackCode };
}

export default function ResetPasswordScreen() {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const routerParams = useLocalSearchParams<{
    mode?: string;
    oobCode?: string;
    code?: string;
    link?: string;
    continueUrl?: string;
  }>();
  const paramKey = Object.keys(routerParams)
    .sort()
    .map((key) => `${key}=${String(routerParams[key as keyof typeof routerParams] ?? '')}`)
    .join('&');

  const [urlParams, setUrlParams] = useState<AuthCallbackParams>({});
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('');
  const [linkError, setLinkError] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      setUrlParams(parseAuthCallbackParams(window.location.href));
      return () => { active = false; };
    }
    Linking.getInitialURL()
      .then((url) => {
        if (active && url) setUrlParams(parseAuthCallbackParams(url));
      })
      .catch(() => {});
    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (url) setUrlParams(parseAuthCallbackParams(url));
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const routerData: AuthCallbackParams = {};
    for (const [key, value] of Object.entries(routerParams)) {
      if (typeof value === 'string') routerData[key] = value;
      else if (Array.isArray(value) && typeof value[0] === 'string') routerData[key] = value[0];
    }
    const { mode, code } = findResetAction({ ...urlParams, ...routerData });
    if (mode && mode !== 'resetPassword') {
      setChecking(false);
      setLinkError('This link is not a password reset link.');
      return;
    }
    if (!code) {
      setChecking(false);
      setLinkError('This password reset link is incomplete or invalid. Request a new one.');
      return;
    }
    if (!isFirebaseConfigured || !auth) {
      setChecking(false);
      setLinkError('Password reset is not available right now.');
      return;
    }
    let active = true;
    setChecking(true);
    setLinkError('');
    verifyPasswordResetCode(auth, code)
      .then((address) => {
        if (!active) return;
        setEmail(address || '');
        setChecking(false);
      })
      .catch((err) => {
        if (!active) return;
        setLinkError(resetErrorMessage(err));
        setChecking(false);
      });
    return () => { active = false; };
    // paramKey covers the router params; urlParams updates when the link arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlParams, paramKey]);

  const rules = passwordRules(password);
  const strength = checkPassword(password);

  const submit = async () => {
    if (busy) return;
    setError('');
    const routerData: AuthCallbackParams = {};
    for (const [key, value] of Object.entries(routerParams)) {
      if (typeof value === 'string') routerData[key] = value;
    }
    const { code } = findResetAction({ ...urlParams, ...routerData });
    if (!auth || !code) {
      setError('This password reset link is incomplete or invalid. Request a new one.');
      return;
    }
    if (strength.score !== 3) {
      setError('The new password must have 8 characters, one number and one symbol.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The two new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await confirmPasswordReset(auth, code, password);
      setPassword('');
      setConfirmPassword('');
      setDone(true);
    } catch (err) {
      setError(resetErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const goToLogin = () => router.replace('/login' as never);
  const requestNewLink = () =>
    router.replace({
      pathname: '/forgot-password',
      params: email ? { email } : {},
    } as never);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <EsogramLogo markWidth={54} fontSize={34} stacked tone={theme.isDark ? 'light' : 'dark'} />
        {checking ? (
          <View style={styles.centerBlock}>
            <ActivityIndicator color={theme.accent} />
            <Text style={[styles.body, { color: theme.textMuted }]}>Checking your reset link…</Text>
          </View>
        ) : linkError ? (
          <View style={styles.centerBlock}>
            <View style={[styles.iconCircle, { backgroundColor: theme.surfaceAlt }]}>
              <Text style={[styles.iconText, { color: theme.danger }]}>!</Text>
            </View>
            <Text style={[styles.title, { color: theme.text }]}>Reset link issue</Text>
            <Text style={[styles.body, { color: theme.textMuted }]}>{linkError}</Text>
            <Pressable onPress={requestNewLink} style={[styles.primary, { backgroundColor: theme.accent }]}>
              <Text style={[styles.primaryText, { color: theme.onAccent }]}>Request a new link</Text>
            </Pressable>
            <Pressable onPress={goToLogin} style={styles.secondary}>
              <Text style={[styles.link, { color: theme.accent }]}>Back to sign in</Text>
            </Pressable>
          </View>
        ) : done ? (
          <View style={styles.centerBlock}>
            <View style={[styles.iconCircle, { backgroundColor: theme.successSoft }]}>
              <Text style={[styles.iconText, { color: theme.success }]}>✓</Text>
            </View>
            <Text style={[styles.title, { color: theme.text }]}>Password changed</Text>
            <Text style={[styles.body, { color: theme.textMuted }]}>You can now sign in to Esogram with your new password.</Text>
            <Pressable onPress={goToLogin} style={[styles.primary, { backgroundColor: theme.accent }]}>
              <Text style={[styles.primaryText, { color: theme.onAccent }]}>Sign in to Esogram</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.form}>
            <Text style={[styles.title, { color: theme.text }]}>Reset your password</Text>
            <Text style={[styles.body, { color: theme.textMuted }]}>
              {email ? `Create a new password for ${email}.` : 'Create a new password for your Esogram account.'}
            </Text>
            <TextInput
              value={password}
              onChangeText={(value) => { setPassword(value); setError(''); }}
              placeholder="New password"
              placeholderTextColor={theme.textMuted}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="newPassword"
              style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
            />
            <TextInput
              value={confirmPassword}
              onChangeText={(value) => { setConfirmPassword(value); setError(''); }}
              placeholder="Confirm new password"
              placeholderTextColor={theme.textMuted}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="newPassword"
              style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
            />
            <Pressable onPress={() => setShowPassword((value) => !value)} style={styles.showRow}>
              <Text style={[styles.link, { color: theme.accent }]}>{showPassword ? 'Hide passwords' : 'Show passwords'}</Text>
            </Pressable>
            <View style={styles.rules}>
              <Rule label="8 characters" ok={rules.length} theme={theme} />
              <Rule label="One number" ok={rules.number} theme={theme} />
              <Rule label="One symbol" ok={rules.symbol} theme={theme} />
              {password ? <Text style={{ color: theme.textMuted, fontSize: 12 }}>Strength: {strength.label}</Text> : null}
            </View>
            {error ? <Text style={{ color: theme.danger, fontSize: 13 }}>{error}</Text> : null}
            <Pressable
              disabled={busy}
              onPress={submit}
              style={[styles.primary, { backgroundColor: theme.accent, opacity: busy ? 0.65 : 1 }]}
            >
              {busy ? <ActivityIndicator color={theme.onAccent} /> : <Text style={[styles.primaryText, { color: theme.onAccent }]}>Change password</Text>}
            </Pressable>
            <Pressable onPress={goToLogin} style={styles.secondary}>
              <Text style={[styles.link, { color: theme.accent }]}>Back to sign in</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Rule({ label, ok, theme }: { label: string; ok: boolean; theme: ReturnType<typeof useTheme> }) {
  return (
    <Text style={{ color: ok ? theme.success : theme.textMuted, fontSize: 12 }}>
      {ok ? '✓' : '•'} {label}
    </Text>
  );
}

const makeStyles = (theme: ReturnType<typeof useTheme>) => StyleSheet.create({
  root: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 36, maxWidth: 520, width: '100%', alignSelf: 'center' },
  centerBlock: { alignItems: 'center', marginTop: 28, gap: 12 },
  form: { marginTop: 28, gap: 12 },
  title: { fontSize: 26, fontWeight: '800', textAlign: 'center' },
  body: { fontSize: 14, lineHeight: 21, textAlign: 'center' },
  iconCircle: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 38, fontWeight: '800' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, minHeight: 50, fontSize: 15 },
  showRow: { alignSelf: 'flex-end', paddingVertical: 4 },
  rules: { gap: 4, marginTop: 2, marginBottom: 4 },
  primary: { minHeight: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, alignSelf: 'stretch' },
  primaryText: { fontSize: 15, fontWeight: '800' },
  link: { fontSize: 14, fontWeight: '700' },
  secondary: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
});
