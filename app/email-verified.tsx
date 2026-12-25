import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { auth } from '@/lib/firebase';

export default function EmailVerifiedScreen() {
  const params = useLocalSearchParams<{ error?: string }>();
  const error = useMemo(() => typeof params.error === 'string' ? params.error : '', [params.error]);
  const verified = !error && Boolean(auth?.currentUser?.emailVerified);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.content}>
        <View style={[styles.iconWrap, error ? styles.errorWrap : styles.successWrap]}>
          <Text style={styles.icon}>{error ? '!' : '✓'}</Text>
        </View>
        <Text style={styles.title}>{error ? 'Verification link issue' : 'Email verified'}</Text>
        <Text style={styles.body}>
          {error || (verified
            ? 'Your email address is confirmed. Your Esogram account is ready.'
            : 'Your email address has been confirmed. Sign in to continue to Esogram.')}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace(verified ? '/onboarding' as never : '/login' as never)}
          style={styles.button}>
          <Text style={styles.buttonText}>{error ? 'Back to sign in' : 'Continue to Esogram'}</Text>
        </Pressable>
        {error ? (
          <Pressable onPress={() => router.replace('/verify-email' as never)} style={styles.secondary}>
            <Text style={styles.secondaryText}>Request a new verification link</Text>
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#121212' },
  content: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28 },
  iconWrap: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  successWrap: { backgroundColor: 'rgba(24,119,242,0.16)' },
  errorWrap: { backgroundColor: 'rgba(255,90,90,0.16)' },
  icon: { color: '#1877F2', fontSize: 42, fontWeight: '700' },
  title: { color: '#FFFFFF', fontSize: 27, fontWeight: '700', textAlign: 'center', marginBottom: 12 },
  body: { color: '#BDBDBD', fontSize: 15, lineHeight: 23, textAlign: 'center', marginBottom: 28 },
  button: { minHeight: 50, width: '100%', borderRadius: 12, backgroundColor: '#1877F2', alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondary: { padding: 16 },
  secondaryText: { color: '#1877F2', fontSize: 14, fontWeight: '600' },
});
