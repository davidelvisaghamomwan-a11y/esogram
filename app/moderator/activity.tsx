import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { apiRequest } from '@/lib/api';
import { useTheme } from '@/lib/theme';

export default function Activity() {
  const t = useTheme();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useFocusEffect(
    useCallback(() => {
      let ok = true;
      apiRequest<any>('/api/moderation/audit')
        .then((x) => ok && setRows(x.entries || []))
        .catch(() => ok && setRows([]))
        .finally(() => ok && setLoading(false));
      return () => {
        ok = false;
      };
    }, [])
  );
  return (
    <SafeAreaView style={[s.screen, { backgroundColor: t.background }]}>
      <ModeratorBackground />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <ModeratorHeader title="Moderation audit log" />
        <Text style={{ color: t.textMuted, marginBottom: 14 }}>Recorded report decisions and account enforcement actions.</Text>
        {loading ? (
          <ActivityIndicator color={t.accent} />
        ) : (
          rows.map((r) => (
            <View key={r.id} style={[s.card, { borderBottomColor: t.border }]}>
              <Text style={{ color: t.text, fontWeight: '800' }}>{r.action}</Text>
              <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 4 }}>Moderator: @{r.moderator_username} · Target: @{r.target_username || '—'}</Text>
              <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 3 }}>{r.reason || 'No reason recorded'} · {r.created_at}</Text>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  card: { paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
});
