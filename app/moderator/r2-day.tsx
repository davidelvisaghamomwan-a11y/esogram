import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { loadR2Inventory } from '@/lib/cloudflareDatabaseCache';
import { countLabel, formatCompactBytes, formatDateKey, groupR2ByDay, groupR2ByHour } from '@/lib/cloudflareDatabase';
import { useTheme } from '@/lib/theme';

export default function R2DayPage() {
  const t = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string }>();
  const dateKey = String(params.date ?? '');
  const [inventory, setInventory] = useState<Awaited<ReturnType<typeof loadR2Inventory>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setInventory(await loadR2Inventory());
      setError('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load this day');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const day = useMemo(
    () => groupR2ByDay(inventory?.objects ?? []).find((item) => item.key === dateKey) ?? null,
    [inventory, dateKey]
  );
  const hours = useMemo(() => (day ? groupR2ByHour(day.objects) : []), [day]);

  return (
    <SafeAreaView style={[s.root, { backgroundColor: t.background }]}>
      <ModeratorBackground />
      <ScrollView contentContainerStyle={s.body}>
        <ModeratorHeader title={formatDateKey(dateKey)} fallback="/moderator/r2" />
        {loading && !inventory ? <ActivityIndicator color={t.accent} style={{ margin: 24 }} /> : null}
        {!!error && <Text style={{ color: t.danger, marginVertical: 10 }}>{error}</Text>}
        {inventory && !day ? <Text style={{ color: t.textMuted }}>No objects were uploaded on this day.</Text> : null}
        {day ? <>
          <Text style={{ color: t.textMuted, fontSize: 12, marginBottom: 12 }}>
            {countLabel(day.count, 'object')} · {formatCompactBytes(day.size)} · newest hour first
          </Text>
          {hours.map((hour) => (
            <Pressable
              key={hour.hour}
              onPress={() => router.push(`/moderator/r2-hour?date=${encodeURIComponent(dateKey)}&hour=${hour.hour}` as never)}
              accessibilityRole="button"
              accessibilityLabel={`${hour.label}: ${countLabel(hour.count, 'object')}, ${formatCompactBytes(hour.size)}`}
              style={[s.row, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={[s.title, { color: t.text }]}>
                {hour.label} · {countLabel(hour.count, 'object')} · {formatCompactBytes(hour.size)}
              </Text>
              <Text style={{ color: t.textMuted, fontSize: 22 }}>›</Text>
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
  row: { minHeight: 66, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 13, fontWeight: '800', lineHeight: 18 },
});
