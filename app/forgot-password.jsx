import { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Image,
  Pressable,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Roboto_400Regular, Roboto_500Medium, Roboto_600SemiBold, useFonts } from '@expo-google-fonts/roboto';
import { router, useLocalSearchParams } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { LanguageMenu } from '@/components/LanguageMenu';
import { isApiConfigured, sendPasswordReset } from '@/lib/api';
import { isFirebaseConfigured } from '@/lib/config';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * "Trouble Logging In?" — the screen a failed sign-in lands on. Firebase sends
 * the reset link itself, so this screen only needs the address.
 */
const ForgottenLogin = () => {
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
    <SafeAreaView style={{ flex: 1, backgroundColor: '#ffffff' }} edges={['top', 'bottom']}>
<View style={styles.screen}>
      <View style={styles.header}>
        <Pressable onPress={() => router.replace('/')} hitSlop={10}>
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={styles.backArrow}
          />
        </Pressable>
        <LanguageMenu />
      </View>

      <View style={styles.content}>
        <View style={styles.lockCircle}>
          <View style={styles.lockShackle} />
          <View style={styles.lockBody} />
        </View>

        <Text style={styles.title}>{t.forgotPassword.title}</Text>
        <Text style={styles.body}>{t.forgotPassword.promptEmail}</Text>

        <TextInput
          placeholder={t.forgotPassword.identifierPlaceholder}
          placeholderTextColor="#8E8E93"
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
            <ActivityIndicator color="#ffffff" />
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

        <TouchableOpacity onPress={() => router.replace('/createaccount')}>
          <Text style={styles.link}>{t.forgotPassword.create}</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => router.replace('/')} style={styles.backRow}>
          <Text style={styles.link}>{t.forgotPassword.back}</Text>
        </TouchableOpacity>
      </View>
    </View>
</SafeAreaView>
  );
};

const styles = {
  screen: {
    flex: 1,
    backgroundColor: '#FAFAFA',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 44,
    paddingHorizontal: 16,
  },
  backArrow: {
    width: 24,
    height: 24,
    resizeMode: 'contain',
  },
  content: {
    paddingHorizontal: 32,
    paddingTop: 40,
  },
  lockCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
    borderColor: '#262626',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  lockShackle: {
    width: 20,
    height: 16,
    borderWidth: 2,
    borderColor: '#262626',
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomWidth: 0,
    marginBottom: -2,
  },
  lockBody: {
    width: 28,
    height: 20,
    borderWidth: 2,
    borderColor: '#262626',
    borderRadius: 4,
  },
  title: {
    fontFamily: 'Roboto_600SemiBold',
    fontSize: 20,
    color: '#262626',
    textAlign: 'center',
  },
  body: {
    fontFamily: 'Roboto_400Regular',
    fontSize: 14,
    color: '#262626',
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 12,
    marginBottom: 22,
  },
  field: {
    borderBottomWidth: 1,
    borderBottomColor: '#DBDBDB',
    paddingVertical: 12,
    fontSize: 15,
    color: '#262626',
    fontFamily: 'Roboto_400Regular',
  },
  primaryButton: {
    backgroundColor: '#0095F6',
    borderRadius: 8,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  primaryButtonBusy: {
    opacity: 0.6,
  },
  primaryLabel: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  error: {
    color: '#ED4956',
    fontSize: 13,
    marginTop: 12,
    textAlign: 'center',
  },
  notice: {
    color: '#262626',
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
    backgroundColor: '#DBDBDB',
  },
  orText: {
    color: '#8E8E93',
    fontSize: 13,
    fontWeight: '600',
  },
  link: {
    color: '#0095F6',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  backRow: {
    marginTop: 26,
  },
};

export default ForgottenLogin;
