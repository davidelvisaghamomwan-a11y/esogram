import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiRequest } from '@/lib/api';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { useTheme } from '@/lib/theme';

type Entry = {
  id: string; user_id: string; username: string; email?: string | null;
  session_id?: string | null; action: string; ip?: string | null;
  city?: string | null; region?: string | null; country?: string | null; created_at: string;
};

export default function LoginActivity() {
  const t = useTheme();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    apiRequest<{ available: boolean; entries: Entry[] }>('/api/moderation/login-activity')
      .then((result) => {
        if (!active) return;
        setEntries(result.entries ?? []);
        setMessage(result.available ? '' : 'Login activity collection is unavailable.');
      })
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : 'Access denied'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  return (
    <SafeAreaView style={[s.screen, { backgroundColor: t.background }]}>
      <ModeratorBackground />
      <ScrollView contentContainerStyle={{ padding: 18, gap: 12 }}>
        <ModeratorHeader title="Login & security activity" />
        <Text style={{ color: t.textMuted, lineHeight: 20 }}>
          Recent sign-ins, sign-outs and device revocations. IP-derived locations are approximate.
        </Text>
        {loading ? <ActivityIndicator color={t.accent} /> : null}
        {!loading && message ? <Text style={{ color: t.textMuted }}>{message}</Text> : null}
        {!loading && !message && entries.length === 0 ? <Text style={{ color: t.textMuted }}>No login events have been recorded yet.</Text> : null}
        {entries.map((entry) => (
          <View key={entry.id} style={[s.card, { borderColor: t.border, backgroundColor: t.surface }]}>
            <Text style={[s.action, { color: t.text }]}>{entry.action.replaceAll('_', ' ')}</Text>
            <Text style={{ color: t.text }}>{entry.username}{entry.email ? ` · ${entry.email}` : ''}</Text>
            <Text style={{ color: t.textMuted, fontSize: 12 }}>
              {[entry.city, entry.region, entry.country].filter(Boolean).join(', ') || 'Location unavailable'}
              {entry.ip ? ` · ${entry.ip}` : ''}
            </Text>
            <Text style={{ color: t.textMuted, fontSize: 12 }}>{new Date(entry.created_at).toLocaleString()}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  title: { fontSize: 24, fontWeight: '900', marginBottom: 2 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 13, gap: 6 },
  action: { fontSize: 14, fontWeight: '800', textTransform: 'capitalize' },
});