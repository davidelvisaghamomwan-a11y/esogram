import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  Roboto_300Light,
  Roboto_400Regular,
  Roboto_500Medium,
  Roboto_600SemiBold,
  useFonts,
} from '@expo-google-fonts/roboto';
import { router } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { LanguageMenu } from '@/components/LanguageMenu';
import { ApiError, isApiConfigured, signUp } from '@/lib/api';
import { isFirebaseConfigured } from '@/lib/config';

const USERNAME_PATTERN = /^[a-z0-9._]{3,30}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const Createaccount = () => {
  const [fontsLoaded, fontError] = useFonts({
    Roboto_500Medium,
    Roboto_300Light,
    Roboto_600SemiBold,
    Roboto_400Regular,
  });

  const { t } = useLanguage();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleCreate = async () => {
    if (busy) return;
    setError('');

    const handle = username.trim().toLowerCase();

    // Offline preview: no Worker, so there is nothing to register against.
    if (!isApiConfigured) {
      router.replace('/home');
      return;
    }
    if (!isFirebaseConfigured) {
      setError(t.login.notConfigured);
      return;
    }
    if (!USERNAME_PATTERN.test(handle)) {
      setError(t.createAccount.invalidUsername);
      return;
    }
    const address = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(address)) {
      setError(t.createAccount.invalidEmail);
      return;
    }
    if (password.length < 8) {
      setError(t.createAccount.weakPassword);
      return;
    }

    setBusy(true);
    try {
      await signUp(handle, password, displayName.trim() || undefined, address);
      router.replace('/home');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(
          err.code === 'email_taken' || err.code === 'auth/email-already-in-use'
            ? t.createAccount.emailTaken
            : t.createAccount.usernameTaken
        );
      } else if (err instanceof ApiError && err.code === 'invalid_email') {
        setError(t.createAccount.invalidEmail);
      } else if (err instanceof ApiError && err.code === 'weak_password') {
        setError(t.createAccount.weakPassword);
      } else if (err instanceof ApiError && err.status === 400) {
        setError(err.message || t.createAccount.invalidUsername);
      } else if (
        err instanceof ApiError &&
        (err.code === 'firebase_not_configured' || err.code === 'auth_not_configured')
      ) {
        setError(t.login.notConfigured);
      } else {
        setError(t.createAccount.failed);
      }
    } finally {
      setBusy(false);
    }
  };

  if (!fontsLoaded && !fontError) {
    return null; // or a loading spinner
  }

  const inputStyle = {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderRadius: 10,
    color: '#000000',
    padding: 10,
    paddingVertical: 15,
    borderColor: '#c4c4c4ff',
    marginTop: 14,
  };

  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 35, flex: 1, backgroundColor: '#ffffff' }}>
      <View
        style={{
          position: 'absolute',
          top: 40,
          flexDirection: 'row',
          justifyContent: 'flex-start',
          alignItems: 'center',
        }}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={{ width: 24, height: 24, marginLeft: 10, resizeMode: 'contain' }}
          />
        </Pressable>
      </View>
      <View style={{ position: 'absolute', top: 38, right: 12 }}>
        <LanguageMenu />
      </View>

      <View style={{ marginTop: 50 }}>
        <Text style={{ fontSize: 27, fontFamily: 'Roboto_600SemiBold', top: 10 }}>
          {t.createAccount.title}
        </Text>
        <Text
          style={{
            fontFamily: 'Roboto_400Regular',
            position: 'relative',
            marginTop: 15,
            fontSize: 15,
          }}>
          {t.createAccount.helper}
        </Text>

        <TextInput
          placeholder={t.createAccount.usernamePlaceholder}
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          style={inputStyle}
        />
        <TextInput
          placeholder={t.createAccount.emailPlaceholder}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          style={inputStyle}
        />
        <TextInput
          placeholder={t.createAccount.passwordPlaceholder}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          style={inputStyle}
        />
        <TextInput
          placeholder={t.createAccount.namePlaceholder}
          value={displayName}
          onChangeText={setDisplayName}
          style={inputStyle}
        />

        {error ? (
          <Text style={{ color: '#ED4956', fontSize: 13, marginTop: 10 }}>{error}</Text>
        ) : null}

        <Text
          style={{
            fontFamily: 'Roboto_400Regular',
            position: 'relative',
            marginTop: 15,
            fontSize: 14,
            color: '#9e9e9eff',
          }}>
          {t.createAccount.notice}
        </Text>

        <TouchableOpacity onPress={handleCreate} disabled={busy}>
          <View
            style={{
              backgroundColor: '#3879e2ff',
              borderRadius: 35,
              marginTop: 20,
              paddingVertical: 10,
              alignItems: 'center',
              opacity: busy ? 0.7 : 1,
            }}>
            {busy ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text
                style={{
                  color: '#ffffff',
                  fontFamily: 'Roboto_500Medium',
                }}>
                {t.createAccount.next}
              </Text>
            )}
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => router.replace('/')}
          style={{
            backgroundColor: '#ffffff',
            alignItems: 'center',
            borderColor: '#c4c4c4ff',
            borderWidth: 1,
            paddingVertical: 10,
            borderRadius: 35,
            marginTop: 12,
          }}>
          <Text style={{ fontFamily: 'Roboto_500Medium' }}>
            {t.createAccount.haveAccount}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

export default Createaccount;
