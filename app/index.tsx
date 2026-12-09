import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { LanguageMenu } from '@/components/LanguageMenu';
import { EsogramLogo } from '@/components/EsogramLogo';
import { ApiError, isApiConfigured, signIn } from '@/lib/api';

export default function App() {
  const router = useRouter();
  const { t } = useLanguage();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const onCreateAccountPress = () => {
    router.navigate('/createaccount');
  };

  const onForgotPasswordPress = () => {
    router.navigate('/forgot-password');
  };

  const onLoginPress = async () => {
    if (busy) return;
    setError('');

    // Without a Worker there is nothing to authenticate against; keep the
    // offline preview usable instead of blocking it behind a dead button.
    if (!isApiConfigured) {
      router.navigate('/home');
      return;
    }
    if (!identifier.trim() || !password) {
      setError(t.login.missing);
      return;
    }

    setBusy(true);
    try {
      await signIn(identifier.trim(), password);
      router.replace('/home');
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? t.login.wrong : t.login.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <View
        style={{
          position: 'absolute',
          top: 40,
          left: 0,
          right: 0,
          flexDirection: 'row',
          justifyContent: 'center',
          alignItems: 'center',
        }}>
        <LanguageMenu />
      </View>

      <View style={{ marginBottom: 50 }}>
        <EsogramLogo markSize={62} fontSize={36} />
      </View>
      <View style={{ padding: 10, alignSelf: 'stretch' }}>
        <TextInput
          placeholder="Email address"
          keyboardType="email-address"
          value={identifier}
          onChangeText={setIdentifier}
          autoCapitalize="none"
          autoCorrect={false}
          style={{
            backgroundColor: '#ffffff',
            borderWidth: 1,
            borderColor: '#3a3838ff',
            borderRadius: 10,
            paddingHorizontal: 15,
            paddingVertical: 10,
            marginBottom: 15,
            textAlign: 'left',
          }}
        />
        <TextInput
          placeholder={t.login.password}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={onLoginPress}
          style={{
            backgroundColor: '#ffffff',
            borderWidth: 1,
            borderColor: '#3a3838ff',
            borderRadius: 10,
            paddingHorizontal: 15,
            paddingVertical: 10,
            marginBottom: 15,
            textAlign: 'left',
          }}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>

      <TouchableOpacity
        style={{
          backgroundColor: '#1877F2',
          borderRadius: 30,
          alignSelf: 'stretch',
          alignItems: 'center',
          marginHorizontal: 20,
          paddingVertical: 10,
          opacity: busy ? 0.7 : 1,
        }}
        onPress={onLoginPress}
        disabled={busy}>
        {busy ? (
          <ActivityIndicator color="#ffffff" />
        ) : (
          <Text style={{ color: 'white', fontWeight: 'bold' }}>{t.login.submit}</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity style={{ marginTop: 20 }} onPress={onForgotPasswordPress}>
        <Text style={{ color: '#000000', fontWeight: 'bold' }}>{t.login.forgot}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={{
          marginBottom: 20,
          justifyContent: 'flex-end',
          position: 'absolute',
          bottom: 40,
          backgroundColor: '#FFFFFF',
          borderWidth: 1,
          borderColor: '#1877F2',
          borderRadius: 30,
          left: 20,
          right: 20,
          alignItems: 'center',
          paddingVertical: 10,
        }}
        onPress={onCreateAccountPress}>
        <Text style={{ color: '#1877F2', fontWeight: 'bold' }}>{t.login.create}</Text>
      </TouchableOpacity>
      <Text
        style={{
          color: '#757070ff',
          fontWeight: 'bold',
          bottom: 27,
          position: 'absolute',
        }}>
        ∞ Meta
      </Text>

      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {
    color: '#ED4956',
    fontSize: 12,
    marginTop: -6,
    marginBottom: 6,
    paddingHorizontal: 6,
  },
});
