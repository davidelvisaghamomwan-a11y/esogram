import { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Roboto_400Regular, Roboto_500Medium, Roboto_600SemiBold, useFonts } from '@expo-google-fonts/roboto';
import { router, useLocalSearchParams } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { TOUCH_TARGET, useLayout } from '@/lib/layout';
import { LanguageMenu } from '@/components/LanguageMenu';
import { isApiConfigured, sendPasswordReset } from '@/lib/api';
import { isFirebaseConfigured } from '@/lib/config';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * "Trouble Logging In?" — the screen a failed sign-in lands on. Firebase sends
 * the reset link itself, so this screen only needs the address.
 */
const ForgottenLogin = () => {
  const theme = useTheme();
  const styles = makeStyles(theme);
  const { width, gutter } = useLayout();
  const lockSize = Math.round(Math.min(96, Math.max(64, width * 0.22)));
  const [fontsLoaded, fontError] = useFonts({
    Roboto_500Medium,
    Roboto_400Regular,
    Roboto_600SemiBold,
  });

  const { t } = useLanguage();
  // A failed sign-in passes the address it tried, so the field starts filled.
  const params = useLocalSearchParams();

  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleRequest = async () => {
    if (busy) return;
    setError('');
    setNotice('');

    const address = email.trim().toLowerCase();
    if (!address) {
      setError(t.forgotPassword.missingIdentifier);
      return;
    }
    if (!EMAIL_PATTERN.test(address)) {
      setError(t.forgotPassword.invalidEmail);
      return;
    }

    // Offline preview: no Worker and no Firebase, so nothing is sent.
    if (!isApiConfigured) {
      setNotice(t.forgotPassword.sent);
      return;
    }
    if (!isFirebaseConfigured) {
      setError(t.login.notConfigured);
      return;
    }

    setBusy(true);
    try {
      await sendPasswordReset(address);
      setNotice(t.forgotPassword.sent);
    } catch {
      setError(t.forgotPassword.failed);
    } finally {
      setBusy(false);
    }
  };

  if (!fontsLoaded && !fontError) {
    return null; // or a loading spinner
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['top', 'bottom']}>
<View style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.replace('/')}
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
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: gutter, paddingBottom: 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View
          style={[
            styles.lockCircle,
            { width: lockSize, height: lockSize, borderRadius: lockSize / 2 },
          ]}>
          <View style={styles.lockShackle} />
          <View style={styles.lockBody} />
        </View>

        <Text style={styles.title}>{t.forgotPassword.title}</Text>
        <Text style={styles.body}>{t.forgotPassword.promptEmail}</Text>

        <TextInput
          placeholder={t.forgotPassword.identifierPlaceholder}
          placeholderTextColor={theme.textMuted}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={handleRequest}
          style={styles.field}
        />

        <TouchableOpacity
          style={[styles.primaryButton, busy && styles.primaryButtonBusy]}
          onPress={handleRequest}
          disabled={busy}>
          {busy ? (
            <ActivityIndicator color={theme.onAccent} />
          ) : (
            <Text style={styles.primaryLabel}>{t.forgotPassword.submit}</Text>
          )}
        </TouchableOpacity>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        <View style={styles.orRow}>
          <View style={styles.orLine} />
          <Text style={styles.orText}>{t.forgotPassword.or}</Text>
          <View style={styles.orLine} />
        </View>

        <TouchableOpacity onPress={() => router.replace('/createaccount')} style={styles.linkRow}>
          <Text style={styles.link}>{t.forgotPassword.create}</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => router.replace('/')} style={styles.linkRow}>
          <Text style={styles.link}>{t.forgotPassword.back}</Text>
        </TouchableOpacity>
      </ScrollView>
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
    paddingTop: 26,
  },
  lockCircle: {
    borderWidth: 2,
    borderColor: theme.border,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  lockShackle: {
    width: 20,
    height: 16,
    borderWidth: 2,
    borderColor: theme.border,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomWidth: 0,
    marginBottom: -2,
  },
  lockBody: {
    width: 28,
    height: 20,
    borderWidth: 2,
    borderColor: theme.border,
    borderRadius: 4,
  },
  title: {
    fontFamily: 'Roboto_600SemiBold',
    fontSize: 20,
    color: theme.text,
    textAlign: 'center',
  },
  body: {
    fontFamily: 'Roboto_400Regular',
    fontSize: 14,
    color: theme.text,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 12,
    marginBottom: 22,
  },
  field: {
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
    minHeight: TOUCH_TARGET,
    paddingVertical: 12,
    fontSize: 15,
    color: theme.text,
    fontFamily: 'Roboto_400Regular',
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
  error: {
    color: theme.danger,
    fontSize: 13,
    marginTop: 12,
    textAlign: 'center',
  },
  notice: {
    color: theme.text,
    fontSize: 13,
    marginTop: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    marginTop: 26,
    marginBottom: 18,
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
  link: {
    color: theme.accent,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  linkRow: {
    marginTop: 8,
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
  },
});

export default ForgottenLogin;
