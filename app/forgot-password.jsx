import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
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
import {
  ApiError,
  completePasswordReset,
  isApiConfigured,
  requestPasswordReset,
} from '@/lib/api';

const CODE_PATTERN = /^\d{6}$/;

const Forgotpassword = () => {
  const [fontsLoaded, fontError] = useFonts({
    Roboto_500Medium,
    Roboto_300Light,
    Roboto_600SemiBold,
    Roboto_400Regular,
  });

  const { t } = useLanguage();

  const [step, setStep] = useState('request');
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [firebaseResetSent, setFirebaseResetSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleRequest = async () => {
    if (busy) return;
    setError('');
    setInfo('');

    const handle = identifier.trim().toLowerCase();
    if (!handle) {
      setError(t.forgotPassword.missingIdentifier);
      return;
    }
    if (handle.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(handle)) {
      setError(t.forgotPassword.invalidEmail);
      return;
    }

    // Offline preview: there is no Worker to create a code.
    if (!isApiConfigured) {
      setIdentifier(handle);
      setInfo(t.forgotPassword.sent);
      setStep('complete');
      return;
    }

    setBusy(true);
    try {
      const result = await requestPasswordReset(handle);
      setIdentifier(handle);
      if (result.firebase) {
        setFirebaseResetSent(true);
        setInfo(t.forgotPassword.emailSent);
        setStep('complete');
        return;
      }
      if (result.code) {
        setCode(result.code);
        setInfo(t.forgotPassword.previewCodeLabel);
      } else if (result.delivery === 'email') {
        setInfo(t.forgotPassword.emailSent);
      } else {
        setInfo(t.forgotPassword.noEmailOnFile);
      }
      setStep('complete');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'email_not_configured') {
        setError(t.forgotPassword.emailNotConfigured);
      } else if (err instanceof ApiError && err.code === 'invalid_email') {
        setError(t.forgotPassword.invalidEmail);
      } else if (err instanceof ApiError && err.code === 'email_send_failed') {
        setError(t.forgotPassword.emailSendFailed);
      } else {
        setError(t.forgotPassword.failed);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async () => {
    if (busy) return;
    setError('');

    if (!CODE_PATTERN.test(code.trim())) {
      setError(t.forgotPassword.codeInvalid);
      return;
    }
    if (password.length < 8) {
      setError(t.forgotPassword.weakPassword);
      return;
    }
    if (!isApiConfigured) {
      router.replace('/home');
      return;
    }

    setBusy(true);
    try {
      await completePasswordReset(identifier, code.trim(), password);
      router.replace('/home');
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        setError(t.forgotPassword.codeInvalid);
      } else if (err instanceof ApiError && err.status === 401) {
        setError(t.forgotPassword.codeInvalid);
      } else {
        setError(t.forgotPassword.failed);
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
    marginTop: 16,
  };

  const primaryButton = {
    backgroundColor: '#3879e2ff',
    borderRadius: 35,
    marginTop: 20,
    paddingVertical: 10,
    alignItems: 'center',
    opacity: busy ? 0.7 : 1,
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
        <Text style={{ fontSize: 24, fontFamily: 'Roboto_600SemiBold', top: 10 }}>
          {t.forgotPassword.title}
        </Text>

        {step === 'request' ? (
          <View>
            <Text style={{ fontFamily: 'Roboto_400Regular', marginTop: 15 }}>
              {t.forgotPassword.promptEmail}
            </Text>
            <TouchableOpacity onPress={() => setNotice(t.forgotPassword.cantResetNotice)}>
              <Text style={{ fontFamily: 'Roboto_500Medium', color: '#3879e2ff', marginTop: 2 }}>
                {t.forgotPassword.cantReset}
              </Text>
            </TouchableOpacity>

            <TextInput
              placeholder={t.forgotPassword.identifierPlaceholder}
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              autoCorrect={false}
              style={inputStyle}
            />

            <TouchableOpacity onPress={handleRequest} disabled={busy}>
              <View style={primaryButton}>
                {busy ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={{ color: '#ffffff', fontFamily: 'Roboto_500Medium' }}>
                    {t.forgotPassword.submit}
                  </Text>
                )}
              </View>
            </TouchableOpacity>

            <Text
              style={{
                textAlign: 'center',
                marginVertical: 20,
                fontFamily: 'Roboto_400Regular',
                color: '#808080',
              }}>
              ────────────── {t.forgotPassword.or} ───────────────
            </Text>
            <TouchableOpacity
              onPress={() => setNotice(t.forgotPassword.facebookNotice)}
              style={{
                backgroundColor: '#ffffff',
                alignItems: 'center',
                borderColor: '#c4c4c4ff',
                borderWidth: 1,
                paddingVertical: 7,
                borderRadius: 35,
              }}>
              <Text style={{ fontFamily: 'Roboto_500Medium' }}>
                {t.forgotPassword.facebook}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View>
            {firebaseResetSent ? (
              <>
                <Text style={{ fontFamily: 'Roboto_400Regular', marginTop: 15 }}>{info}</Text>
                <TouchableOpacity onPress={() => router.replace('/')}>
                  <Text style={{ fontFamily: 'Roboto_500Medium', color: '#3879e2ff', marginTop: 20 }}>
                    Back to login
                  </Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={{ fontFamily: 'Roboto_400Regular', marginTop: 15 }}>{info}</Text>
            {code ? (
              <Text
                style={{
                  fontFamily: 'Roboto_600SemiBold',
                  fontSize: 24,
                  letterSpacing: 6,
                  marginTop: 10,
                  color: '#3879e2ff',
                }}>
                {code}
              </Text>
            ) : null}

            <TextInput
              placeholder={t.forgotPassword.codePlaceholder}
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              maxLength={6}
              style={inputStyle}
            />
            <TextInput
              placeholder={t.forgotPassword.newPasswordPlaceholder}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              style={inputStyle}
            />

            <TouchableOpacity onPress={handleComplete} disabled={busy}>
              <View style={primaryButton}>
                {busy ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={{ color: '#ffffff', fontFamily: 'Roboto_500Medium' }}>
                    {t.forgotPassword.submitCode}
                  </Text>
                )}
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setStep('request');
                setCode('');
                setPassword('');
                setInfo('');
                setFirebaseResetSent(false);
                setError('');
              }}>
              <Text
                style={{
                  fontFamily: 'Roboto_500Medium',
                  textAlign: 'center',
                  marginTop: 14,
                }}>
                {t.forgotPassword.startOver}
              </Text>
            </TouchableOpacity>
              </>
            )}
          </View>
        )}

        {error !== '' ? (
          <Text
            style={{
              textAlign: 'center',
              marginTop: 14,
              fontFamily: 'Roboto_400Regular',
              color: '#ED4956',
            }}>
            {error}
          </Text>
        ) : null}

        {notice !== '' ? (
          <Text
            style={{
              textAlign: 'center',
              marginTop: 12,
              fontFamily: 'Roboto_400Regular',
              color: '#3879e2ff',
            }}>
            {notice}
          </Text>
        ) : null}
      </View>
    </View>
  );
};

export default Forgotpassword;
