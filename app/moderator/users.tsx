import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { apiRequest } from '@/lib/api';
import { useTheme } from '@/lib/theme';

type UserRow = { id: string; username: string; email?: string | null; display_name?: string | null; location?: string | null; created_at: string; report_count: number; latest_enforcement?: string | null; enforcement_reason?: string | null; enforcement_expires_at?: string | null };

export default function Users() {
  const t = useTheme();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async (query: string) => {
    setLoading(true);
    setError('');
    try {
      const r = await apiRequest<{ users: UserRow[] }>('/api/moderation/users?q=' + encodeURIComponent(query));
      setRows(r.users || []);
    } catch (e: any) {
      setRows([]);
      setError(e?.message || 'Search failed');
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(''); }, [load]));
  const search = () => void load(q);
  const enforce = async (user: UserRow, action: 'warning' | 'restrict' | 'suspend' | 'ban' | 'restore') => {
    const note = (reason[user.id] || '').trim();
    if (note.length < 5) {
      setError('Enter a reason of at least five characters before applying an action.');
      return;
    }
    setBusy(user.id);
    setError('');
    try {
      await apiRequest('/api/moderation/users/' + encodeURIComponent(user.id) + '/enforcement', { method: 'POST', body: JSON.stringify({ action, reason: note }) });
      setRows((old) => old.map((x) => (x.id === user.id ? { ...x, latest_enforcement: action, enforcement_reason: note, enforcement_expires_at: null } : x)));
    } catch (e: any) {
      setError(e?.message || 'The moderation action failed');
    } finally {
      setBusy('');
    }
  };
  const disabled = (u: UserRow) => ['suspend', 'ban'].includes(u.latest_enforcement || '') && (u.latest_enforcement === 'ban' || !u.enforcement_expires_at || Date.parse(u.enforcement_expires_at) > Date.now());
  return (
    <SafeAreaView style={[s.screen, { backgroundColor: t.background }]}>
      <ModeratorBackground />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <ModeratorHeader title="User investigations" />
        <Text style={{ color: t.textMuted, marginBottom: 12 }}>Search accounts, review account metadata and apply audited enforcement actions. Every action requires a reason.</Text>
        <View style={[s.search, { borderColor: t.border, backgroundColor: t.surface }]}>
          <TextInput value={q} onChangeText={setQ} placeholder="Username, email or user ID" placeholderTextColor={t.textMuted} style={{ flex: 1, color: t.text }} />
          <Pressable onPress={search}><Text style={{ color: t.accent, fontWeight: '800' }}>Search</Text></Pressable>
        </View>
        {!!error && <Text style={{ color: t.danger, marginBottom: 12 }}>{error}</Text>}
        {loading ? <ActivityIndicator color={t.accent} /> : rows.map((u) => (
          <View key={u.id} style={[s.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={s.row}>
              <Text style={{ color: t.text, fontWeight: '900' }}>@{u.username}</Text>
              <Text style={{ color: disabled(u) ? t.danger : '#16834A', fontWeight: '900', fontSize: 11 }}>{disabled(u) ? 'DISABLED' : 'ACTIVE'}</Text>
            </View>
            <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 5 }}>{u.email || 'No email on file'}</Text>
            <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 4 }}>User ID: {u.id}</Text>
            <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 4 }}>Location: {u.location || 'Not shared'}</Text>
            <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 4 }}>Joined: {u.created_at} · Reports: {u.report_count}</Text>
            {!!u.enforcement_reason && <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 8 }}>Latest action: {u.latest_enforcement} · {u.enforcement_reason}</Text>}
            <TextInput value={reason[u.id] || ''} onChangeText={(v) => setReason((old) => ({ ...old, [u.id]: v }))} placeholder="Reason for moderation action (required)" placeholderTextColor={t.textMuted} style={[s.input, { color: t.text, borderColor: t.border, backgroundColor: t.background }]} />
            <View style={s.actions}>
              {(['warning', 'restrict', 'suspend', 'ban', 'restore'] as const).map((action) => (
                <Pressable key={action} disabled={busy === u.id} onPress={() => enforce(u, action)} style={[s.action, { backgroundColor: action === 'ban' ? t.danger : action === 'restore' ? '#16834A' : t.accent, opacity: busy === u.id ? 0.6 : 1 }]}>
                  <Text style={s.actionText}>{action === 'suspend' ? 'Suspend' : action === 'ban' ? 'Disable permanently' : action === 'restore' ? 'Restore' : action[0].toUpperCase() + action.slice(1)}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderWidth: 1, borderRadius: 12, marginBottom: 16 },
  card: { padding: 14, borderWidth: 1, borderRadius: 12, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  input: { borderWidth: 1, borderRadius: 9, padding: 10, marginTop: 12, fontSize: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 11 },
  action: { paddingHorizontal: 10, paddingVertical: 9, borderRadius: 8 },
  actionText: { color: '#fff', fontSize: 10, fontWeight: '900' },
});
