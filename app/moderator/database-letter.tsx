import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { loadD1Overview } from '@/lib/cloudflareDatabaseCache';
import { countLabel, groupD1Tables } from '@/lib/cloudflareDatabase';
import { useTheme } from '@/lib/theme';

export default function DatabaseLetterPage() {
  const t = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ letter?: string }>();
  const letter = String(params.letter ?? '').trim().toUpperCase().slice(0, 1) || '#';
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof loadD1Overview>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setOverview(await loadD1Overview());
      setError('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load tables');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const folder = useMemo(
    () => groupD1Tables(overview?.tables ?? []).find((item) => item.letter === letter) ?? null,
    [overview, letter]
  );

  return (
    <SafeAreaView style={[s.root, { backgroundColor: t.background }]}>
      <ModeratorBackground />
      <ScrollView contentContainerStyle={s.body}>
        <ModeratorHeader title={letter === '#' ? 'Other tables' : `${letter} tables`} fallback="/moderator/database" />
        {loading && !overview ? <ActivityIndicator color={t.accent} style={{ margin: 24 }} /> : null}
        {!!error && <Text style={{ color: t.danger, marginVertical: 10 }}>{error}</Text>}
        {overview && !folder ? <Text style={{ color: t.textMuted }}>No tables start with this letter.</Text> : null}
        {folder ? <>
          <Text style={{ color: t.textMuted, fontSize: 12, marginBottom: 12 }}>{countLabel(folder.count, 'table')}</Text>
          {folder.tables.map((name) => (
            <Pressable
              key={name}
              onPress={() => router.push(`/moderator/database-table?name=${encodeURIComponent(name)}` as never)}
              accessibilityRole="button"
              accessibilityLabel={`Open table ${name}`}
              style={[s.row, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={[s.name, { color: t.text }]}>{name}</Text>
              <Text style={{ color: t.textMuted, fontSize: 20 }}>›</Text>
            </Pressable>
          ))}
        </> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 16, paddingBottom: 48 },
  row: { minHeight: 54, borderWidth: 1, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 11, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 13, fontWeight: '700', lineHeight: 18 },
});
