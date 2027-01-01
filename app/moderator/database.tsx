import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { ModeratorSearchBox } from '@/components/ModeratorSearchBox';
import { loadD1Overview } from '@/lib/cloudflareDatabaseCache';
import { countLabel, formatBytes, groupD1Tables, searchD1Tables } from '@/lib/cloudflareDatabase';
import { useTheme } from '@/lib/theme';

export default function AdminDatabase() {
  const t = useTheme();
  const router = useRouter();
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof loadD1Overview>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    try {
      const result = await loadD1Overview(refresh);
      setOverview(result);
      setError('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load live D1 information');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const tables = useMemo(() => overview?.tables ?? [], [overview]);
  const folders = useMemo(() => groupD1Tables(tables), [tables]);
  const matches = useMemo(() => searchD1Tables(tables, query), [tables, query]);
  const searching = query.trim().length > 0;

  const openTable = (name: string) => {
    router.push(`/moderator/database-table?name=${encodeURIComponent(name)}` as never);
  };

  return (
    <SafeAreaView style={[s.root, { backgroundColor: t.background }]}>
      <ModeratorBackground />
      <ScrollView
        contentContainerStyle={s.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={t.accent} colors={[t.accent]} />}
      >
        <ModeratorHeader title="Live Esogram D1" fallback="/moderator/cloudflare-database" />
        <View style={s.titleRow}>
          <View style={{ flex: 1 }}>
            <Text style={[s.sub, { color: t.textMuted }]}>Production database · read-only</Text>
          </View>
          <Pressable
            onPress={() => void load(true)}
            accessibilityRole="button"
            accessibilityLabel="Refresh live D1 data"
            style={[s.refresh, { borderColor: t.border, backgroundColor: t.surface }]}>
            <Text style={{ color: t.accent, fontWeight: '800', fontSize: 12 }}>Refresh</Text>
          </Pressable>
        </View>

        {loading && !overview ? <ActivityIndicator color={t.accent} style={{ margin: 24 }} /> : null}
        {!!error && <View style={[s.error, { borderColor: t.danger }]}><Text style={{ color: t.danger }}>{error}</Text><Pressable onPress={() => void load(true)}><Text style={{ color: t.accent, fontWeight: '800', marginTop: 8 }}>Retry</Text></Pressable></View>}

        {overview ? <>
          <View style={s.stats}>
            <Stat label="Tables" value={String(overview.tableCount)} />
            <Stat label="Database size" value={formatBytes(overview.storageBytes)} />
            <Stat label="Pages" value={overview.pageCount == null ? '—' : overview.pageCount.toLocaleString()} />
            <Stat label="Page size" value={formatBytes(overview.pageSizeBytes)} />
          </View>
          <Text style={{ color: t.textMuted, fontSize: 10, marginTop: 8 }}>
            Cloudflare D1 · {overview.database} · Updated {new Date(overview.refreshedAt).toLocaleString()}
          </Text>

          <ModeratorSearchBox
            value={query}
            onChangeText={setQuery}
            placeholder="Search tables"
            accessibilityLabel="Search D1 tables"
          />

          {searching ? <>
            <View style={s.listHead}>
              <Text style={[s.heading, { color: t.text }]}>Search results</Text>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>{countLabel(matches.length, 'table')}</Text>
            </View>
            {matches.length === 0 ? <Text style={{ color: t.textMuted, fontSize: 13 }}>No tables match this search.</Text> : matches.map((name) => (
              <Pressable key={name} onPress={() => openTable(name)} accessibilityRole="button" accessibilityLabel={`Open table ${name}`} style={[s.tableRow, { backgroundColor: t.surface, borderColor: t.border }]}>
                <Text style={[s.tableName, { color: t.text }]}>{name}</Text>
                <Text style={{ color: t.textMuted, fontSize: 20 }}>›</Text>
              </Pressable>
            ))}
          </> : <>
            <View style={s.listHead}>
              <Text style={[s.heading, { color: t.text }]}>Tables</Text>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>A-Z</Text>
            </View>
            <View style={s.folders}>
              {folders.map((folder) => (
                <Pressable
                  key={folder.letter}
                  onPress={() => router.push(`/moderator/database-letter?letter=${encodeURIComponent(folder.letter)}` as never)}
                  accessibilityRole="button"
                  accessibilityLabel={`${folder.letter}: ${countLabel(folder.count, 'table')}`}
                  style={[s.folder, { backgroundColor: t.surface, borderColor: t.border }]}>
                  <Text style={[s.folderMeta, { color: t.text }]}>{folder.letter} · {countLabel(folder.count, 'table')}</Text>
                </Pressable>
              ))}
            </View>
          </>}
        </> : null}
        <Text style={{ color: t.textMuted, fontSize: 10, lineHeight: 15, marginTop: 24 }}>
          Credential-like columns are hidden. No arbitrary SQL or database writes are available here.
        </Text>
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
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  sub: { fontSize: 12 },
  refresh: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 12, minHeight: 40, justifyContent: 'center' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 12, marginBottom: 4 },
  stat: { flexGrow: 1, flexBasis: '47%', borderWidth: 1, borderRadius: 13, padding: 14, minHeight: 78 },
  heading: { fontSize: 17, fontWeight: '900' },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 10 },
  folders: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  folder: { width: '31%', flexGrow: 1, minHeight: 64, borderWidth: 1, borderRadius: 12, padding: 10, justifyContent: 'center' },
  folderMeta: { fontSize: 13, fontWeight: '800' },
  tableRow: { minHeight: 52, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  tableName: { flex: 1, fontSize: 13, fontWeight: '700', lineHeight: 18 },
  error: { borderWidth: 1, borderRadius: 10, padding: 12, marginVertical: 10 },
});
