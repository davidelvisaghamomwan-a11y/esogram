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
import { EsogramLogo } from '@/components/EsogramLogo';
import { Ionicons } from '@expo/vector-icons';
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

  const logoWidth = Math.round(Math.min(160, Math.max(112, width * 0.4)));
  const logoFont = Math.round(Math.min(44, Math.max(32, width * 0.12)));
  const emailEmpty = !email.trim();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }} edges={['top', 'bottom']}>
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
          contentContainerStyle={[styles.content, { paddingHorizontal: Math.max(gutter, 24) }]}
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

          <View style={styles.iconCircle}>
            <Ionicons name="lock-closed" size={56} color="#0B5CAD" />
          </View>

          <Text style={styles.title}>Forgot Password</Text>
          <Text style={styles.subtitle}>Enter your email to receive reset code</Text>

          <View style={styles.inputBox}>
            <Ionicons name="mail-outline" size={20} color="#8E8E8E" />
            <TextInput
              placeholder="Email"
              placeholderTextColor="#8E8E8E"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={handleRequest}
              style={styles.inputText}
            />
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <TouchableOpacity
            style={[
              styles.primaryButton,
              (emailEmpty || busy) && styles.primaryButtonDisabled,
            ]}
            onPress={handleRequest}
            disabled={emailEmpty || busy}>
            <Text style={styles.primaryLabel}>{busy ? 'Sending...' : 'Send Code'}</Text>
          </TouchableOpacity>

          {notice ? <Text style={styles.notice}>{notice}</Text> : null}

          <TouchableOpacity onPress={() => router.replace('/')} style={styles.backLink}>
            <Text style={styles.backLabel}>← Back to Login</Text>
          </TouchableOpacity>
        </ScrollView>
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
    paddingTop: 60,
    paddingBottom: 24,
  },
  logo: {
    alignSelf: 'center',
  },
  iconCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#DBEAFE',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 40,
  },
  title: {
    color: '#000000',
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 24,
  },
  subtitle: {
    color: '#737373',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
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
    marginTop: 32,
  },
  inputText: {
    flex: 1,
    height: '100%',
    fontSize: 15,
    color: '#000000',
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
    marginTop: 24,
  },
  primaryButtonDisabled: {
    backgroundColor: '#B2DFFC',
  },
  primaryLabel: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
  },
  notice: {
    color: '#262626',
    fontSize: 13,
    marginTop: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  backLink: {
    alignSelf: 'center',
    marginTop: 24,
    minHeight: 48,
    justifyContent: 'center',
  },
  backLabel: {
    color: '#0095F6',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
});

export default ForgottenLogin;
