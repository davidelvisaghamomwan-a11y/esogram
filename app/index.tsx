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
import {
  ApiError,
  isApiConfigured,
  isEmailVerified,
  linkAccount,
  refreshEmailVerified,
  sendVerificationEmail,
  signIn,
  signOut,
} from '@/lib/api';
import { isFirebaseConfigured } from '@/lib/firebase';

export default function App() {
  const router = useRouter();
  const { t } = useLanguage();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // A Firebase account can exist without a profile row (an old D1 account that
  // was never linked). The email is taken, so a new account cannot help; offer
  // the link step instead.
  const [linking, setLinking] = useState(false);
  const [oldUsername, setOldUsername] = useState('');
  // An old account is linked by its email, so the Firebase address must be verified.
  const [verified, setVerified] = useState(false);
  const [notice, setNotice] = useState('');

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
    if (!isFirebaseConfigured) {
      setError('Firebase sign-in is not configured in this build.');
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
      if (err instanceof ApiError && err.code === 'profile_missing') {
        // The Firebase session stays (see lib/api.ts signIn), so the link form
        // below can use its token.
        setError('');
        setNotice('');
        setVerified(isEmailVerified());
        setLinking(true);
      } else if (err instanceof ApiError && err.code === 'firebase_not_configured') {
        setError('Firebase sign-in is not configured in this build.');
      } else if (err instanceof ApiError && err.status === 401) {
        setError(t.login.wrong);
      } else {
        // Network, server or setup fault: the Firebase session stays, so a retry
        // can work.
        setError(t.login.failed);
      }
    } finally {
      setBusy(false);
    }
  };

  const onLinkPress = async () => {
    if (busy) return;
    setError('');
    setNotice('');
    if (!oldUsername.trim()) {
      setError('Enter your previous Esogram username.');
      return;
    }

    setBusy(true);
    try {
      await linkAccount(oldUsername.trim().toLowerCase());
      router.replace('/home');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'email_not_verified') {
        setVerified(false);
        setError('Verify your Firebase email address before linking your old account.');
      } else if (err instanceof ApiError && err.code === 'email_mismatch') {
        setError('The email address does not match that old account.');
      } else if (err instanceof ApiError && (err.code ?? '').includes('already_')) {
        setError('This account is already linked or registered.');
      } else if (err instanceof ApiError && err.status === 404) {
        setError('No matching old account was found.');
      } else {
        setError(t.login.failed);
      }
    } finally {
      setBusy(false);
    }
  };

  const onSendVerify = async () => {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await sendVerificationEmail();
      setNotice('Verification email sent. Open it, then check verification here.');
    } catch {
      setError(t.login.failed);
    } finally {
      setBusy(false);
    }
  };

  const onCheckVerified = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await refreshEmailVerified();
      setVerified(ok);
      setError(ok ? '' : 'Verify your Firebase email address before linking your old account.');
      if (ok) setNotice('');
    } finally {
      setBusy(false);
    }
  };

  const onCancelLink = async () => {
    // Drop the unused Firebase session, so the next attempt starts clean.
    await signOut();
    setLinking(false);
    setOldUsername('');
    setVerified(false);
    setNotice('');
    setError('');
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
          placeholder={t.login.username}
          value={identifier}
          onChangeText={setIdentifier}
          keyboardType="email-address"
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

        {linking ? (
          <View style={styles.linkPanel}>
            {verified ? (
              <>
                <Text style={styles.linkNotice}>{'Your Firebase account has no Esogram profile yet. Link your previous account by username.'}</Text>
                <TextInput
                  placeholder={'Previous Esogram username'}
                  value={oldUsername}
                  onChangeText={setOldUsername}
                  autoCapitalize="none"
                  autoCorrect={false}
                  onSubmitEditing={onLinkPress}
                  style={styles.linkInput}
                />
                <TouchableOpacity onPress={onLinkPress} disabled={busy} style={styles.linkButton}>
                  {busy ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.linkButtonLabel}>{'Link my old account'}</Text>
                  )}
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.linkNotice}>{'Verify your Firebase email address before linking your old account.'}</Text>
                <TouchableOpacity onPress={onSendVerify} disabled={busy} style={styles.linkButton}>
                  <Text style={styles.linkButtonLabel}>{'Send verification email'}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={onCheckVerified} disabled={busy}>
                  <Text style={styles.linkButtonLabelDark}>{'I verified my email'}</Text>
                </TouchableOpacity>
              </>
            )}
            {notice ? <Text style={styles.linkNotice}>{notice}</Text> : null}
            <TouchableOpacity onPress={onCancelLink} disabled={busy}>
              <Text style={styles.linkCancel}>{'Cancel and sign out'}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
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
  linkPanel: {
    borderWidth: 1,
    borderColor: '#3a3838ff',
    borderRadius: 10,
    padding: 12,
    backgroundColor: '#f7f7f7',
  },
  linkNotice: {
    fontSize: 12,
    color: '#262626',
    marginBottom: 8,
  },
  linkInput: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#3a3838ff',
    borderRadius: 10,
    paddingHorizontal: 15,
    paddingVertical: 8,
    marginBottom: 10,
  },
  linkButton: {
    backgroundColor: '#1877F2',
    borderRadius: 30,
    alignItems: 'center',
    paddingVertical: 8,
  },
  linkButtonLabel: {
    color: '#ffffff',
    fontWeight: 'bold',
  },
  linkButtonLabelDark: {
    color: '#1877F2',
    fontWeight: 'bold',
    textAlign: 'center',
    marginTop: 10,
  },
  linkCancel: {
    color: '#262626',
    fontWeight: 'bold',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 10,
  },
});
