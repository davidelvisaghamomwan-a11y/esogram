import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { useTheme } from '@/lib/theme';

type Overview = {
  database: string;
  source: string;
  tableCount: number;
  tables: string[];
  storageBytes: number;
  pageCount: number;
  pageSizeBytes: number;
  freePages: number;
  refreshedAt: string;
};
type TableData = { table: string; columns: string[]; rows: Array<Record<string, unknown>>; rowCount: number; limit: number };

const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
};

export default function AdminDatabase() {
  const t = useTheme();
  const router = useRouter();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [selected, setSelected] = useState('');
  const [tableData, setTableData] = useState<TableData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (refresh = false) => {
    refresh ? setRefreshing(true) : setLoading(true);
    try {
      const result = await apiRequest<Overview>('/api/admin/database/overview');
      setOverview(result);
      setError('');
      if (selected && !result.tables.includes(selected)) {
        setSelected('');
        setTableData(null);
      }
    } catch (e: any) {
      setError(e?.message || 'Could not load live D1 information');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selected]);

  const openTable = async (name: string) => {
    setSelected(name);
    setTableData(null);
    setError('');
    try {
      const result = await apiRequest<TableData>('/api/admin/database/tables/' + encodeURIComponent(name));
      setTableData(result);
    } catch (e: any) {
      setError(e?.message || 'Could not read this table');
    }
  };

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <SafeAreaView style={[s.root, { backgroundColor: t.background }]}>
      <ScrollView
        contentContainerStyle={s.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={t.accent} colors={[t.accent]} />}
      >
        <Pressable onPress={() => router.back()}><Text style={{ color: t.accent, fontWeight: '800' }}>‹ Back to Admin Center</Text></Pressable>
        <Text style={[s.title, { color: t.text }]}>Live Esogram D1</Text>
        <Text style={[s.sub, { color: t.textMuted }]}>Read-only view of the connected production database. Refresh to fetch the latest schema and records.</Text>

        {loading ? <ActivityIndicator color={t.accent} style={{ margin: 24 }} /> : null}
        {!!error && <View style={[s.error, { borderColor: t.danger }]}><Text style={{ color: t.danger }}>{error}</Text><Pressable onPress={() => void load()}><Text style={{ color: t.accent, fontWeight: '800', marginTop: 8 }}>Retry</Text></Pressable></View>}

        {overview ? <>
          <View style={s.stats}>
            <Stat label="Tables" value={String(overview.tableCount)} />
            <Stat label="Database size" value={formatBytes(overview.storageBytes)} />
            <Stat label="Pages" value={overview.pageCount.toLocaleString()} />
            <Stat label="Free pages" value={overview.freePages.toLocaleString()} />
          </View>
          <View style={[s.note, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Text style={{ color: t.accent, fontWeight: '900' }}>LIVE PRODUCTION CONNECTION</Text>
            <Text style={{ color: t.text, marginTop: 5, fontSize: 12 }}>Source: Cloudflare D1 · {overview.database} · Read-only</Text>
            <Text style={{ color: t.textMuted, marginTop: 4, fontSize: 11 }}>Last refreshed: {new Date(overview.refreshedAt).toLocaleString()}</Text>
          </View>
          <Text style={[s.heading, { color: t.text }]}>Database tables</Text>
          <Text style={{ color: t.textMuted, fontSize: 12, marginBottom: 10 }}>Select a table to inspect up to 30 latest available rows. Credential-like columns are hidden.</Text>
          <View style={s.tableList}>
            {overview.tables.map((name) => <Pressable key={name} onPress={() => void openTable(name)} style={[s.tableButton, { backgroundColor: selected === name ? t.accent : t.surface, borderColor: selected === name ? t.accent : t.border }]}>
              <Text numberOfLines={1} style={{ color: selected === name ? t.onAccent : t.text, fontWeight: '700', flex: 1 }}>{name}</Text>
              <Text style={{ color: selected === name ? t.onAccent : t.textMuted }}>›</Text>
            </Pressable>)}
          </View>
          {selected ? <View style={{ marginTop: 22 }}>
            <Text style={[s.heading, { color: t.text }]}>{selected}</Text>
            {!tableData ? <ActivityIndicator color={t.accent} style={{ margin: 18 }} /> : <>
              <Text style={{ color: t.textMuted, fontSize: 11, marginBottom: 8 }}>{tableData.rowCount} rows returned · maximum {tableData.limit} · read-only</Text>
              {tableData.rows.length === 0 ? <Text style={{ color: t.textMuted }}>No rows found.</Text> : tableData.rows.map((row, index) => <View key={String(row.id ?? index)} style={[s.record, { backgroundColor: t.surface, borderColor: t.border }]}>
                <Text style={{ color: t.accent, fontSize: 10, fontWeight: '900', marginBottom: 7 }}>RECORD {index + 1}</Text>
                {tableData.columns.map((column) => <View key={column} style={s.field}>
                  <Text style={{ color: t.textMuted, fontSize: 10, width: '34%' }}>{column}</Text>
                  <Text selectable style={{ color: t.text, fontSize: 11, flex: 1 }}>{row[column] == null ? '—' : typeof row[column] === 'object' ? JSON.stringify(row[column]) : String(row[column])}</Text>
                </View>)}
              </View>)}
            </>}
          </View> : null}
        </> : null}
        <Text style={{ color: t.textMuted, fontSize: 10, lineHeight: 15, marginTop: 24 }}>This screen does not run arbitrary SQL or modify records. Usage billing totals are managed by Cloudflare and are not represented by these per-query results.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const t = useTheme();
  return <View style={[s.stat, { backgroundColor: t.surface, borderColor: t.border }]}><Text style={{ color: t.text, fontSize: 21, fontWeight: '900' }}>{value}</Text><Text style={{ color: t.textMuted, fontSize: 11, marginTop: 4 }}>{label}</Text></View>;
}

const s = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 16, paddingBottom: 48 },
  title: { fontSize: 27, fontWeight: '900', marginTop: 14 },
  sub: { fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 16 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginBottom: 12 },
  stat: { flexGrow: 1, flexBasis: '47%', borderWidth: 1, borderRadius: 13, padding: 14, minHeight: 78 },
  note: { borderWidth: 1, borderRadius: 13, padding: 14, marginBottom: 18 },
  heading: { fontSize: 17, fontWeight: '900', marginTop: 12, marginBottom: 9 },
  tableList: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tableButton: { width: '48%', minHeight: 42, borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 5 },
  record: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 9 },
  field: { flexDirection: 'row', paddingVertical: 5, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#77777733' },
  error: { borderWidth: 1, borderRadius: 10, padding: 12, marginVertical: 10 },
});
