import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { refreshEmailVerified, sendVerificationEmail, signOut } from '@/lib/api';

export default function VerifyEmailScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ email?: string }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('Open the confirmation email from Esogram and tap the verification link. Then return here.');
  const [error, setError] = useState('');

  const checkVerification = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (await refreshEmailVerified()) {
        router.replace('/onboarding' as never);
      } else {
        setMessage('Your email is not verified yet. Open the latest Esogram confirmation email, then try again.');
      }
    } catch {
      setError('Could not check verification. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await sendVerificationEmail();
      setMessage('A new confirmation email has been sent. Check your inbox and spam folder.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the confirmation email.');
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    await signOut().catch(() => {});
    router.replace('/');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={styles.content}>
        <Text style={[styles.icon, { color: theme.accent }]}>✉</Text>
        <Text style={[styles.title, { color: theme.text }]}>Confirm your email</Text>
        <Text style={[styles.email, { color: theme.text }]}>{params.email ?? ''}</Text>
        <Text style={[styles.body, { color: theme.textMuted }]}>{message}</Text>
        {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
        {busy ? <ActivityIndicator color={theme.accent} style={styles.spinner} /> : null}
        <Pressable disabled={busy} onPress={() => void checkVerification()} style={[styles.primary, { backgroundColor: theme.accent, opacity: busy ? 0.6 : 1 }]}>
          <Text style={[styles.primaryText, { color: theme.onAccent }]}>I&apos;ve verified my email</Text>
        </Pressable>
        <Pressable disabled={busy} onPress={() => void resend()} style={styles.secondary}>
          <Text style={[styles.secondaryText, { color: theme.accent }]}>Resend confirmation email</Text>
        </Pressable>
        <Pressable onPress={() => void leave()} style={styles.secondary}>
          <Text style={[styles.secondaryText, { color: theme.textMuted }]}>Use another account</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flex: 1, justifyContent: 'center', padding: 28 },
  icon: { fontSize: 44, textAlign: 'center', marginBottom: 16 },
  title: { fontSize: 25, fontWeight: '700', textAlign: 'center', marginBottom: 12 },
  email: { fontSize: 15, fontWeight: '600', textAlign: 'center', marginBottom: 14 },
  body: { fontSize: 14, lineHeight: 21, textAlign: 'center', marginBottom: 20 },
  error: { fontSize: 13, textAlign: 'center', marginBottom: 12 },
  spinner: { marginBottom: 12 },
  primary: { minHeight: 50, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  primaryText: { fontSize: 15, fontWeight: '700' },
  secondary: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  secondaryText: { fontSize: 14, fontWeight: '600' },
});
