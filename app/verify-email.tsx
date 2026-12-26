import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { auth } from '@/lib/firebase';
import { confirmEmailCode, fetchSessionUser, sendEmailConfirmationCode, signOut } from '@/lib/api';
import { rememberAccountProfile } from '@/store/accountStore';

export default function VerifyEmailScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ email?: string }>();
  const email = (typeof params.email === 'string' && params.email) || auth?.currentUser?.email || '';
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('Tap Send confirmation code. We email a 6-digit code to this address.');
  const [error, setError] = useState('');

  const verifyCode = async () => {
    if (busy) return;
    setError('');
    if (code.replace(/\D/g, '').length !== 6) {
      setError('Enter the 6-digit code from the email.');
      return;
    }
    setBusy(true);
    try {
      await confirmEmailCode(email, code);
      const profile = await fetchSessionUser().catch(() => null);
      if (profile) await rememberAccountProfile(profile).catch(() => false);
      router.replace('/onboarding' as never);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm the code.');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await sendEmailConfirmationCode(email);
      setMessage('A new confirmation code has been sent. Check your inbox and spam folder.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the confirmation code.');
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
        <Text style={[styles.email, { color: theme.text }]}>{email}</Text>
        <Text style={[styles.body, { color: theme.textMuted }]}>{message}</Text>
        <TextInput
          value={code}
          onChangeText={(value) => {
            setCode(value.replace(/\D/g, '').slice(0, 6));
            setError('');
          }}
          placeholder="6-digit code"
          placeholderTextColor={theme.textMuted}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={6}
          style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
          accessibilityLabel="Confirmation code"
        />
        {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
        {busy ? <ActivityIndicator color={theme.accent} style={styles.spinner} /> : null}
        <Pressable disabled={busy} onPress={() => void verifyCode()} style={[styles.primary, { backgroundColor: theme.accent, opacity: busy ? 0.6 : 1 }]}>
          <Text style={[styles.primaryText, { color: theme.onAccent }]}>Confirm email</Text>
        </Pressable>
        <Pressable disabled={busy} onPress={() => void resend()} style={styles.secondary}>
          <Text style={[styles.secondaryText, { color: theme.accent }]}>Send confirmation code</Text>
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
  input: { minHeight: 50, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, fontSize: 18, textAlign: 'center', letterSpacing: 4, marginBottom: 12 },
  error: { fontSize: 13, textAlign: 'center', marginBottom: 12 },
  spinner: { marginBottom: 12 },
  primary: { minHeight: 50, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  primaryText: { fontSize: 15, fontWeight: '700' },
  secondary: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  secondaryText: { fontSize: 14, fontWeight: '600' },
});
