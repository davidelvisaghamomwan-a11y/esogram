import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { useTheme } from '@/lib/theme';

type Moderator = { id: string; email: string; username?: string | null; display_name?: string | null; created_at: string; user_id?: string | null };
export default function ModeratorTeam() {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [rows, setRows] = useState<Moderator[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest<{ moderators: Moderator[] }>('/api/admin/moderators');
      setRows(result.moderators || []);
      setError('');
    } catch (e: any) { setError(e?.message || 'Could not load moderators'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const add = async () => {
    const value = email.trim().toLowerCase();
    if (!value) { setError('Enter the moderator email address.'); return; }
    setSaving(true); setError('');
    try {
      await apiRequest('/api/admin/moderators', { method: 'POST', body: JSON.stringify({ email: value }) });
      setEmail('');
      await load();
      Alert.alert('Moderator added', 'This email now has Moderator Center access. If the person has not registered yet, access will activate when they sign in with this email.');
    } catch (e: any) { setError(e?.message || 'Could not add moderator'); }
    finally { setSaving(false); }
  };
  const remove = (moderator: Moderator) => Alert.alert('Remove moderator?', 'This will immediately revoke Moderator Center access for ' + moderator.email + '.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => {
      try { await apiRequest('/api/admin/moderators/' + encodeURIComponent(moderator.id), { method: 'DELETE' }); await load(); }
      catch (e: any) { setError(e?.message || 'Could not remove moderator'); }
    } },
  ]);
  return <SafeAreaView style={[s.screen, { backgroundColor: theme.background }]}>
    <ModeratorBackground />
    <ScrollView contentContainerStyle={s.content}>
      <ModeratorHeader title="Manage moderators" />
      <Text style={[s.sub, { color: theme.textMuted }]}>Only the Esogram administrator can add or remove platform moderators. Moderator access is assigned by email and checked by the Worker on every protected request.</Text>
      <View style={[s.form, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[s.label, { color: theme.text }]}>Add moderator by email</Text>
        <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder="Email" placeholderTextColor={theme.textMuted} style={[s.input, { color: theme.text, borderColor: theme.border }]} />
        <Pressable disabled={saving} onPress={add} style={[s.button, { backgroundColor: theme.accent, opacity: saving ? 0.6 : 1 }]}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>Add moderator</Text>}
        </Pressable>
        <Text style={[s.hint, { color: theme.textMuted }]}>You can add someone before they create an Esogram account. They must sign in using the exact email address you add.</Text>
      </View>
      {!!error && <Text style={[s.error, { color: theme.danger }]}>{error}</Text>}
      <View style={s.heading}><Text style={[s.section, { color: theme.text }]}>Current moderators</Text><Pressable onPress={load}><Text style={{ color: theme.accent, fontWeight: '700' }}>Refresh</Text></Pressable></View>
      {loading ? <ActivityIndicator color={theme.accent} style={{ margin: 20 }} /> : rows.length === 0 ? <Text style={{ color: theme.textMuted }}>No additional moderators have been added.</Text> : rows.map(item => <View key={item.id} style={[s.row, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={{ flex: 1 }}>
          <Text style={[s.email, { color: theme.text }]}>{item.email}</Text>
          <Text style={[s.hint, { color: theme.textMuted }]}>{item.username ? '@' + item.username : 'Access by email · account may not be registered yet'}</Text>
        </View>
        <Pressable onPress={() => remove(item)}><Text style={[s.remove, { color: theme.danger }]}>Remove</Text></Pressable>
      </View>)}
    </ScrollView>
  </SafeAreaView>;
}
const s = StyleSheet.create({
  screen: { flex: 1 }, content: { padding: 18, paddingBottom: 40 },
  title: { fontSize: 27, fontWeight: '900' }, sub: { fontSize: 13, lineHeight: 19, marginTop: 7, marginBottom: 20 },
  form: { borderWidth: 1, borderRadius: 14, padding: 15 }, label: { fontSize: 14, fontWeight: '800', marginBottom: 10 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 15 },
  button: { minHeight: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 11 },
  buttonText: { color: '#fff', fontSize: 14, fontWeight: '800' }, hint: { fontSize: 11, lineHeight: 16, marginTop: 7 },
  error: { fontSize: 13, marginTop: 12 }, heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 25, marginBottom: 12 },
  section: { fontSize: 17, fontWeight: '800' }, row: { borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 9, flexDirection: 'row', alignItems: 'center', gap: 12 },
  email: { fontSize: 14, fontWeight: '800' }, remove: { fontSize: 13, fontWeight: '800' },
});