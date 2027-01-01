import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { loadD1Overview, loadR2Inventory } from '@/lib/cloudflareDatabaseCache';
import { formatBytes, formatStorageDecimal } from '@/lib/cloudflareDatabase';
import { useTheme } from '@/lib/theme';

export default function CloudflareDatabasePage() {
  const theme = useTheme();
  const router = useRouter();
  const [d1Count, setD1Count] = useState<number | null>(null);
  const [d1Bytes, setD1Bytes] = useState(0);
  const [r2Count, setR2Count] = useState<number | null>(null);
  const [r2Bytes, setR2Bytes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [d1, r2] = await Promise.all([loadD1Overview(), loadR2Inventory()]);
      setD1Count(d1.tableCount);
      setD1Bytes(d1.storageBytes);
      setR2Count(r2.overview.objectCount ?? r2.objectCount);
      setR2Bytes(r2.overview.storageBytes ?? r2.storageBytes);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not load Cloudflare Database');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <SafeAreaView style={[s.screen, { backgroundColor: theme.background }]}>
      <ModeratorBackground />
      <ScrollView contentContainerStyle={s.content}>
        <ModeratorHeader title="Cloudflare Database" />
        {loading && d1Count === null && r2Count === null ? (
          <ActivityIndicator color={theme.accent} style={{ margin: 24 }} />
        ) : null}
        {!!error ? (
          <View style={[s.errorCard, { backgroundColor: theme.surface, borderColor: theme.danger }]}>
            <Text style={{ color: theme.danger }}>{error}</Text>
            <Pressable onPress={() => void load()} accessibilityRole="button" accessibilityLabel="Retry loading Cloudflare Database" style={s.retry}>
              <Text style={{ color: theme.accent, fontWeight: '800' }}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        <Pressable
          onPress={() => router.push('/moderator/database' as never)}
          accessibilityRole="button"
          accessibilityLabel={d1Count === null ? 'Live Esogram D1' : `Live Esogram D1: ${d1Count} tables, ${formatBytes(d1Bytes)}`}
          style={[s.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={[s.iconBox, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <Text style={[s.icon, { color: theme.accent }]}>▤</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[s.cardTitle, { color: theme.text }]}>Live Esogram D1</Text>
            <Text style={[s.cardSub, { color: theme.textMuted }]}>
              {d1Count === null ? 'Loading tables…' : `${d1Count.toLocaleString()} tables · ${formatBytes(d1Bytes)}`}
            </Text>
          </View>
          <Text style={[s.arrow, { color: theme.textMuted }]}>›</Text>
        </Pressable>

        <Pressable
          onPress={() => router.push('/moderator/r2' as never)}
          accessibilityRole="button"
          accessibilityLabel={r2Count === null ? 'R2 Object Storage' : `R2 Object Storage: ${r2Count} objects, ${formatStorageDecimal(r2Bytes)}`}
          style={[s.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={[s.iconBox, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <Text style={[s.icon, { color: theme.accent }]}>☁</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[s.cardTitle, { color: theme.text }]}>R2 Object Storage</Text>
            <Text style={[s.cardSub, { color: theme.textMuted }]}>
              {r2Count === null ? 'Loading objects…' : `${r2Count.toLocaleString()} objects · ${formatStorageDecimal(r2Bytes)}`}
            </Text>
          </View>
          <Text style={[s.arrow, { color: theme.textMuted }]}>›</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 18, paddingBottom: 40 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: 1, borderRadius: 16, padding: 18, marginTop: 14, minHeight: 96 },
  iconBox: { width: 52, height: 52, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 26, fontWeight: '800' },
  cardTitle: { fontSize: 18, fontWeight: '900' },
  cardSub: { fontSize: 13, marginTop: 6 },
  arrow: { fontSize: 28, fontWeight: '700' },
  errorCard: { borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 8 },
  retry: { alignSelf: 'flex-start', marginTop: 8 },
});
