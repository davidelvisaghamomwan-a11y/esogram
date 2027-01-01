import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { apiRequest, fetchAccountAppealAttachment } from '@/lib/api';
import { useTheme } from '@/lib/theme';

type Appeal = { id: string; user_id: string; reason: string; status: string; created_at: string; username: string; email: string; restriction_type: string; restriction_reason: string; expires_at: string | null; review_note?: string | null };

export default function AccountAppeals() {
  const t = useTheme();
  const [rows, setRows] = useState<Appeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await apiRequest<{ appeals: Appeal[] }>('/api/moderation/account-appeals?status=pending');
      setRows(r.appeals || []);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load appeals');
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const view = async (id: string, kind: 'front' | 'back' | 'evidence') => {
    try {
      const result = await fetchAccountAppealAttachment(id, kind);
      setPreview(result.uri);
    } catch (e: any) {
      setError(e?.message || 'Attachment could not be loaded');
    }
  };
  const decide = async (item: Appeal, decision: 'approved' | 'rejected') => {
    const note = (notes[item.id] || '').trim();
    if (note.length < 5) {
      setError('Add a review note of at least five characters before deciding.');
      return;
    }
    setBusy(item.id);
    setError('');
    try {
      await apiRequest('/api/moderation/account-appeals/' + encodeURIComponent(item.id), { method: 'PATCH', body: JSON.stringify({ decision, note }) });
      await load();
    } catch (e: any) {
      setError(e?.message || 'Decision failed');
    } finally {
      setBusy('');
    }
  };
  return (
    <SafeAreaView style={[s.screen, { backgroundColor: t.background }]}>
      <ModeratorBackground />
      <ScrollView contentContainerStyle={s.body}>
        <ModeratorHeader title="Account appeals" />
        <Text style={{ color: t.textMuted, fontSize: 13, lineHeight: 19, marginBottom: 16 }}>Review identity documents and the submitted explanation. Approving an appeal immediately restores normal API access. Every decision is recorded in the moderation audit log.</Text>
        <Pressable onPress={load} style={{ alignSelf: 'flex-end', padding: 8 }}><Text style={{ color: t.accent, fontWeight: '800' }}>Refresh</Text></Pressable>
        {loading ? <ActivityIndicator color={t.accent} style={{ margin: 25 }} /> : error ? <Text style={{ color: t.danger, marginBottom: 12 }}>{error}</Text> : rows.length === 0 ? <Text style={{ color: t.textMuted, marginTop: 18 }}>There are no pending account appeals.</Text> : rows.map((item) => (
          <View key={item.id} style={[s.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Text style={{ color: t.text, fontSize: 15, fontWeight: '900' }}>@{item.username}</Text>
            <Text style={{ color: t.textMuted, fontSize: 11, marginTop: 4 }}>{item.email} · {new Date(item.created_at).toLocaleString()}</Text>
            <Text style={{ color: t.text, fontWeight: '800', marginTop: 14 }}>Appeal explanation</Text>
            <Text style={{ color: t.textMuted, fontSize: 13, lineHeight: 19, marginTop: 5 }}>{item.reason}</Text>
            <Text style={{ color: t.text, fontWeight: '800', marginTop: 14 }}>Original restriction</Text>
            <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 4 }}>{item.restriction_type}: {item.restriction_reason}</Text>
            <View style={s.files}>
              {(['front', 'back', 'evidence'] as const).map((kind) => (
                <Pressable key={kind} onPress={() => view(item.id, kind)} style={[s.file, { borderColor: t.border }]}>
                  <Text style={{ color: t.accent, fontSize: 11, fontWeight: '800' }}>View {kind === 'front' ? 'ID front' : kind === 'back' ? 'ID back' : 'evidence'}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput value={notes[item.id] || ''} onChangeText={(v) => setNotes((old) => ({ ...old, [item.id]: v }))} placeholder="Moderator review note (required)" placeholderTextColor={t.textMuted} style={[s.input, { color: t.text, borderColor: t.border }]} />
            <View style={s.actions}>
              <Pressable disabled={busy === item.id} onPress={() => decide(item, 'approved')} style={[s.action, { backgroundColor: '#16834A' }]}><Text style={s.actionText}>{busy === item.id ? '…' : 'Approve & restore'}</Text></Pressable>
              <Pressable disabled={busy === item.id} onPress={() => decide(item, 'rejected')} style={[s.action, { backgroundColor: t.danger }]}><Text style={s.actionText}>Reject appeal</Text></Pressable>
            </View>
          </View>
        ))}
      </ScrollView>
      <Modal visible={!!preview} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
        <View style={s.modal}>
          <Pressable onPress={() => setPreview(null)} style={s.close}><Text style={{ color: '#fff', fontWeight: '900' }}>Close</Text></Pressable>
          {preview && <Image source={{ uri: preview }} resizeMode="contain" style={{ width: '100%', height: '80%' }} />}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 16, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  files: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 12 },
  file: { borderWidth: 1, borderRadius: 9, padding: 9 },
  input: { borderWidth: 1, borderRadius: 10, padding: 11, marginTop: 14 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  action: { flex: 1, minHeight: 42, borderRadius: 9, alignItems: 'center', justifyContent: 'center', padding: 8 },
  actionText: { color: '#fff', fontSize: 11, fontWeight: '900' },
  modal: { flex: 1, backgroundColor: '#000E', justifyContent: 'center', alignItems: 'center', padding: 20 },
  close: { alignSelf: 'flex-end', padding: 12 },
});
