/**
 * Email prompt for POST /data/download from a blocked account.
 * A blocked user cannot open Settings, so the request starts from a sheet.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSuspendedStore } from '@/store/suspendedStore';
import { SUSPENDED } from './ui';

export function DownloadDataSheet({
  visible,
  onClose,
  defaultEmail = '',
}: {
  visible: boolean;
  onClose: () => void;
  defaultEmail?: string;
}) {
  const insets = useSafeAreaInsets();
  const requestDownload = useSuspendedStore((state) => state.requestDownload);
  const [email, setEmail] = useState(defaultEmail);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setEmail(defaultEmail);
    setMessage('');
    setError('');
  }, [defaultEmail, visible]);

  const send = async () => {
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError('Enter a valid email address.');
      return;
    }
    setBusy(true);
    setError('');
    const result = await requestDownload(value);
    setBusy(false);
    if (!result.ok) {
      setError(result.message ?? 'Could not request your data. Try again.');
      return;
    }
    setMessage(`We will send your download link to ${result.email}.`);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 18) }]}>
          <View style={styles.handle} />
          <View style={styles.titleRow}>
            <View style={styles.flex}>
              <Text style={styles.title}>Download your data</Text>
              <Text style={styles.copy}>
                We will send a secure link to the email on this account. The link expires in 4
                days.
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={styles.close}
              accessibilityRole="button"
              accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={SUSPENDED.text} />
            </Pressable>
          </View>

          <Text style={styles.label}>Email</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="you@example.com"
            placeholderTextColor={SUSPENDED.muted}
            style={styles.input}
            editable={!busy}
            accessibilityLabel="Email for the download link"
          />
          {!!error ? <Text style={styles.error}>{error}</Text> : null}
          {!!message ? (
            <View style={styles.success}>
              <Ionicons name="checkmark-circle" size={19} color={SUSPENDED.green} />
              <Text style={styles.successText}>{message}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={() => void send()}
            disabled={busy || Boolean(message)}
            style={[styles.button, (busy || Boolean(message)) && styles.disabled]}
            accessibilityRole="button"
            accessibilityLabel="Send download link">
            {busy ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>{message ? 'Request sent' : 'Send download link'}</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: SUSPENDED.border,
    marginBottom: 14,
  },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  flex: { flex: 1 },
  title: { color: SUSPENDED.text, fontSize: 20, fontWeight: '700' },
  copy: { color: SUSPENDED.secondary, fontSize: 13, lineHeight: 19, marginTop: 5 },
  close: { width: 36, height: 36, alignItems: 'flex-end', justifyContent: 'center' },
  label: { color: SUSPENDED.text, fontSize: 13, fontWeight: '600', marginTop: 18, marginBottom: 7 },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: SUSPENDED.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    color: SUSPENDED.text,
    fontSize: 15,
    backgroundColor: '#FFFFFF',
  },
  error: { color: SUSPENDED.red, fontSize: 12, marginTop: 8 },
  success: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: SUSPENDED.greenBg,
    borderRadius: 8,
    padding: 11,
    marginTop: 12,
  },
  successText: { flex: 1, color: SUSPENDED.green, fontSize: 12, lineHeight: 17 },
  button: {
    height: 48,
    borderRadius: 8,
    backgroundColor: SUSPENDED.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  disabled: { opacity: 0.55 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
