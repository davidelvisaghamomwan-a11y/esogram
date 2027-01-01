import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { apiRequest } from '@/lib/api';
import type { D1Table } from '@/lib/cloudflareDatabase';
import { useTheme } from '@/lib/theme';

export default function DatabaseTablePage() {
  const t = useTheme();
  const params = useLocalSearchParams<{ name?: string }>();
  const name = String(params.name ?? '');
  const [tableData, setTableData] = useState<D1Table | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!name) {
      setError('No table selected.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await apiRequest<D1Table>('/api/admin/database/tables/' + encodeURIComponent(name));
      setTableData(result);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not read this table');
    } finally {
      setLoading(false);
    }
  }, [name]);

  useEffect(() => { void load(); }, [load]);

  return (
    <SafeAreaView style={[s.root, { backgroundColor: t.background }]}>
      <ModeratorBackground />
      <ScrollView contentContainerStyle={s.body}>
        <ModeratorHeader title="Table detail" fallback="/moderator/database" />
        <Text style={[s.heading, { color: t.text }]}>{name}</Text>
        {loading ? <ActivityIndicator color={t.accent} style={{ margin: 18 }} /> : null}
        {!!error ? <View style={[s.errorBox, { borderColor: t.danger }]}><Text style={{ color: t.danger }}>{error}</Text><Pressable onPress={() => void load()}><Text style={{ color: t.accent, fontWeight: '800', marginTop: 8 }}>Retry</Text></Pressable></View> : null}
        {tableData ? <>
          <Text style={{ color: t.textMuted, fontSize: 11, marginBottom: 8 }}>{tableData.rowCount} rows returned · maximum {tableData.limit} · read-only</Text>
          {tableData.rows.length === 0 ? <Text style={{ color: t.textMuted }}>No rows found.</Text> : tableData.rows.map((row, index) => (
            <View key={String(row.id ?? index)} style={[s.record, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={{ color: t.accent, fontSize: 10, fontWeight: '900', marginBottom: 7 }}>RECORD {index + 1}</Text>
              {tableData.columns.map((column) => (
                <View key={column} style={[s.field, { borderBottomColor: t.border }]}>
                  <Text style={{ color: t.textMuted, fontSize: 10, width: '34%' }}>{column}</Text>
                  <Text selectable style={{ color: t.text, fontSize: 11, flex: 1 }}>{row[column] == null ? '—' : typeof row[column] === 'object' ? JSON.stringify(row[column]) : String(row[column])}</Text>
                </View>
              ))}
            </View>
          ))}
        </> : null}
        <Text style={{ color: t.textMuted, fontSize: 10, lineHeight: 15, marginTop: 24 }}>This screen does not run arbitrary SQL or modify records. Credential-like columns are hidden. Usage billing totals are managed by Cloudflare and are not represented by these per-query results.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 16, paddingBottom: 48 },
  heading: { fontSize: 17, fontWeight: '900', marginTop: 4, marginBottom: 9 },
  record: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 9 },
  field: { flexDirection: 'row', paddingVertical: 5, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  errorBox: { borderWidth: 1, borderRadius: 10, padding: 12, marginVertical: 10 },
});
