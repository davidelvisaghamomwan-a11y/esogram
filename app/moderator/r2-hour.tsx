import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { loadR2Inventory } from '@/lib/cloudflareDatabaseCache';
import { countLabel, formatBytes, formatCompactBytes, formatDateKey, formatHour, groupR2ByDay, groupR2ByHour } from '@/lib/cloudflareDatabase';
import { useTheme } from '@/lib/theme';

export default function R2HourPage() {
  const t = useTheme();
  const params = useLocalSearchParams<{ date?: string; hour?: string }>();
  const dateKey = String(params.date ?? '');
  const hour = Math.max(0, Math.min(23, Number(params.hour ?? 0) || 0));
  const [inventory, setInventory] = useState<Awaited<ReturnType<typeof loadR2Inventory>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setInventory(await loadR2Inventory());
      setError('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load these objects');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const day = useMemo(
    () => groupR2ByDay(inventory?.objects ?? []).find((item) => item.key === dateKey) ?? null,
    [inventory, dateKey]
  );
  const folder = useMemo(
    () => (day ? groupR2ByHour(day.objects).find((item) => item.hour === hour) ?? null : null),
    [day, hour]
  );

  return (
    <SafeAreaView style={[s.root, { backgroundColor: t.background }]}>
      <ModeratorBackground />
      <ScrollView contentContainerStyle={s.body}>
        <ModeratorHeader title={`${formatDateKey(dateKey)} · ${formatHour(hour)}`} fallback="/moderator/r2" />
        {loading && !inventory ? <ActivityIndicator color={t.accent} style={{ margin: 24 }} /> : null}
        {!!error && <Text style={{ color: t.danger, marginVertical: 10 }}>{error}</Text>}
        {inventory && !folder ? <Text style={{ color: t.textMuted }}>No objects were uploaded in this hour.</Text> : null}
        {folder ? <>
          <Text style={{ color: t.textMuted, fontSize: 12, marginBottom: 12 }}>
            {countLabel(folder.count, 'object')} · {formatCompactBytes(folder.size)} · newest first
          </Text>
          {folder.objects.map((object) => (
            <View key={object.key} style={[s.card, { borderColor: t.border, backgroundColor: t.surface }]}>
              <Text selectable numberOfLines={2} style={{ color: t.text, fontSize: 11, fontWeight: '800' }}>{object.key}</Text>
              <Text style={{ color: t.textMuted, fontSize: 10, marginTop: 4 }}>
                {formatBytes(object.size)} · {object.contentType || 'Unknown type'} · {object.uploaded ? new Date(object.uploaded).toLocaleString() : 'Date unavailable'}
              </Text>
            </View>
          ))}
        </> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 16, paddingBottom: 48 },
  card: { borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 7 },
});
