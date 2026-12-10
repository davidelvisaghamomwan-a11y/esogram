import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { useTheme } from '@/lib/theme';

export default function ModerationAppealScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams();
  const id = String(params.id ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const submit = async () => {
    if (!id || reason.trim().length < 10 || busy) return;
    setBusy(true);
    setMessage('');
    try {
      await apiRequest('/api/moderation/ai/' + encodeURIComponent(id) + '/appeal', {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      setMessage('Your appeal has been sent to the Esogram moderation team.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not submit your appeal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[s.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={s.content}>
        <Pressable onPress={() => router.back()}><Text style={{ color: theme.accent, fontWeight: '800' }}>‹ Back</Text></Pressable>
        <Text style={[s.title, { color: theme.text }]}>Appeal moderation decision</Text>
        <Text style={[s.copy, { color: theme.textMuted }]}>Explain why you believe the AI moderation decision was incorrect. A moderator will review your appeal.</Text>
        <TextInput
          value={reason}
          onChangeText={setReason}
          multiline
          textAlignVertical="top"
          placeholder="Write your appeal (at least 10 characters)…"
          placeholderTextColor={theme.textMuted}
          style={[s.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
        />
        {message ? <Text style={{ color: theme.text, marginTop: 12 }}>{message}</Text> : null}
        <Pressable disabled={busy || reason.trim().length < 10} onPress={submit} style={[s.button, { backgroundColor: busy || reason.trim().length < 10 ? theme.textMuted : theme.accent }]}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.buttonText}>Submit appeal</Text>}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 18 },
  title: { fontSize: 25, fontWeight: '900', marginTop: 18 },
  copy: { fontSize: 13, lineHeight: 20, marginTop: 8, marginBottom: 16 },
  input: { minHeight: 170, borderWidth: 1, borderRadius: 12, padding: 14, fontSize: 14 },
  button: { minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  buttonText: { color: '#FFFFFF', fontWeight: '900' },
});
