import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { useTheme } from '@/lib/theme';

type Reply = { id: string; sender_role: 'user' | 'moderator'; message: string; created_at: string };
type SupportRequest = { id: string; topic: string; message: string; status: string; created_at: string; replies: Reply[] };

export default function MySupportRequestsScreen() {
  const t = useTheme();
  const router = useRouter();
  const [rows, setRows] = useState<SupportRequest[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiRequest<{ requests: SupportRequest[] }>('/api/settings/support');
      setRows(result.requests ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your support requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const reply = async (item: SupportRequest) => {
    const message = (drafts[item.id] ?? '').trim();
    if (message.length < 2 || busy) return;
    setBusy(item.id);
    setError('');
    try {
      await apiRequest('/api/settings/support/' + encodeURIComponent(item.id) + '/replies', {
        method: 'POST',
        body: JSON.stringify({ message }),
      });
      setDrafts((old) => ({ ...old, [item.id]: '' }));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your reply could not be sent.');
    } finally {
      setBusy('');
    }
  };

  return (
    <SafeAreaView style={[s.screen, { backgroundColor: t.background }]}>
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()}><Text style={{ color: t.accent, fontWeight: '800' }}>‹ Back to Contact Us</Text></Pressable>
        <Text style={[s.title, { color: t.text }]}>Your support requests</Text>
        <Text style={[s.sub, { color: t.textMuted }]}>Read replies from Esogram Support and send a follow-up in the same conversation.</Text>
        <Pressable onPress={() => void load()} style={s.refresh}><Text style={{ color: t.accent, fontWeight: '800' }}>Refresh</Text></Pressable>
        {error ? <Text style={[s.error, { color: t.danger }]}>{error}</Text> : null}
        {loading ? <ActivityIndicator color={t.accent} style={{ margin: 24 }} /> :
          rows.length === 0 ? <Text style={{ color: t.textMuted, marginTop: 24 }}>You have not sent a support request yet.</Text> :
          rows.map((item) => (
            <View key={item.id} style={[s.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={s.row}>
                <Text style={[s.topic, { color: t.text }]}>{item.topic || 'Support request'}</Text>
                <Text style={[s.status, { color: item.status === 'resolved' ? '#16834A' : t.accent }]}>{item.status.replace('_', ' ').toUpperCase()}</Text>
              </View>
              <Text style={[s.meta, { color: t.textMuted }]}>{new Date(item.created_at).toLocaleString()} · {item.id}</Text>
              <Text style={[s.message, { color: t.text }]}>{item.message}</Text>
              {item.replies?.map((entry) => (
                <View key={entry.id} style={[s.reply, { alignSelf: entry.sender_role === 'user' ? 'flex-end' : 'stretch', backgroundColor: entry.sender_role === 'moderator' ? t.background : t.accent + '18', borderColor: t.border }]}>
                  <Text style={[s.replyBy, { color: entry.sender_role === 'moderator' ? t.accent : t.textMuted }]}>{entry.sender_role === 'moderator' ? 'Esogram Support' : 'You'} · {new Date(entry.created_at).toLocaleString()}</Text>
                  <Text style={[s.replyText, { color: t.text }]}>{entry.message}</Text>
                </View>
              ))}
              <TextInput
                value={drafts[item.id] ?? ''}
                onChangeText={(value) => setDrafts((old) => ({ ...old, [item.id]: value }))}
                placeholder="Write a follow-up…"
                placeholderTextColor={t.textMuted}
                multiline
                editable={busy !== item.id}
                style={[s.input, { color: t.text, backgroundColor: t.background, borderColor: t.border }]}
              />
              <Pressable disabled={busy === item.id || (drafts[item.id] ?? '').trim().length < 2} onPress={() => void reply(item)} style={[s.send, { backgroundColor: t.accent, opacity: busy === item.id ? 0.6 : 1 }]}>
                <Text style={{ color: t.onAccent, fontWeight: '800', fontSize: 12 }}>{busy === item.id ? 'SENDING…' : 'SEND FOLLOW-UP'}</Text>
              </Pressable>
            </View>
          ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 }, body: { padding: 16, paddingBottom: 40 }, title: { fontSize: 26, fontWeight: '900', marginTop: 14 },
  sub: { fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 10 }, refresh: { alignSelf: 'flex-end', padding: 8 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 }, row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  topic: { fontSize: 15, fontWeight: '900', flex: 1 }, status: { fontSize: 10, fontWeight: '900' }, meta: { fontSize: 10, marginTop: 7 },
  message: { fontSize: 13, lineHeight: 19, marginTop: 12 }, reply: { borderWidth: 1, borderRadius: 10, padding: 10, marginTop: 10, maxWidth: '94%' },
  replyBy: { fontSize: 10, fontWeight: '800' }, replyText: { fontSize: 12, lineHeight: 18, marginTop: 5 },
  input: { borderWidth: 1, borderRadius: 10, minHeight: 62, padding: 10, marginTop: 12, textAlignVertical: 'top', fontSize: 13 },
  send: { alignSelf: 'flex-end', minHeight: 38, paddingHorizontal: 13, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginTop: 9 },
  error: { fontSize: 12, marginBottom: 10 },
});
