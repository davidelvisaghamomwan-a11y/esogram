import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { ModeratorSearchBox } from '@/components/ModeratorSearchBox';
import { loadR2Inventory } from '@/lib/cloudflareDatabaseCache';
import {
  countLabel,
  formatBytes,
  formatCompactBytes,
  formatStorageDecimal,
  groupR2ByDay,
  searchR2Objects,
  type R2Object,
} from '@/lib/cloudflareDatabase';
import { useTheme } from '@/lib/theme';

export default function AdminR2() {
  const t = useTheme();
  const router = useRouter();
  const [inventory, setInventory] = useState<Awaited<ReturnType<typeof loadR2Inventory>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  const load = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      setInventory(await loadR2Inventory(force));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load R2 storage');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const objects = useMemo(() => inventory?.objects ?? [], [inventory]);
  const days = useMemo(() => groupR2ByDay(objects), [objects]);
  const matches = useMemo(() => searchR2Objects(objects, query), [objects, query]);
  const searching = query.trim().length > 0;
  const overview = inventory?.overview;

  return (
    <SafeAreaView style={[s.root, { backgroundColor: t.background }]}>
      <ModeratorBackground />
      <ScrollView
        contentContainerStyle={s.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={t.accent} colors={[t.accent]} />}
      >
        <ModeratorHeader title="R2 Object Storage" fallback="/moderator/cloudflare-database" />
        <View style={s.titleRow}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.textMuted, fontSize: 12 }}>Cloudflare R2 · {overview?.bucket ?? 'esogram'} bucket · read-only</Text>
          </View>
          <Pressable
            onPress={() => void load(true)}
            accessibilityRole="button"
            accessibilityLabel="Refresh R2 storage"
            style={[s.refresh, { borderColor: t.border, backgroundColor: t.surface }]}>
            <Text style={{ color: t.accent, fontWeight: '800', fontSize: 12 }}>Refresh</Text>
          </Pressable>
        </View>

        {loading && !inventory ? <ActivityIndicator color={t.accent} style={{ margin: 24 }} /> : null}
        {!!error && <View style={[s.error, { borderColor: t.danger }]}><Text style={{ color: t.danger }}>{error}</Text><Pressable onPress={() => void load(true)}><Text style={{ color: t.accent, fontWeight: '800', marginTop: 8 }}>Retry</Text></Pressable></View>}

        {overview?.available ? <>
          <View style={s.stats}>
            <View style={[s.stat, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={{ color: t.text, fontSize: 21, fontWeight: '900' }}>{overview.objectCount.toLocaleString()}{overview.complete ? '' : '+'}</Text>
              <Text style={{ color: t.textMuted, fontSize: 11, marginTop: 4 }}>{overview.complete ? 'Objects' : 'Objects scanned'}</Text>
            </View>
            <View style={[s.stat, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={{ color: t.text, fontSize: 21, fontWeight: '900' }}>{formatBytes(overview.storageBytes)}</Text>
              <Text style={{ color: t.textMuted, fontSize: 11, marginTop: 4 }}>{overview.complete ? 'Stored object data' : 'Scanned object data'}</Text>
            </View>
          </View>
          {(() => {
            const includedBytes = 10_000_000_000;
            const usedBytes = Math.max(0, overview.storageBytes);
            const remainingBytes = Math.max(0, includedBytes - usedBytes);
            const usedPercent = Math.min(100, (usedBytes / includedBytes) * 100);
            return (
              <View style={[s.usageCard, { backgroundColor: t.background, borderColor: t.border }]}>
                <View style={s.usageTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 }}>STORAGE USAGE</Text>
                    <Text style={{ color: t.text, fontSize: 27, fontWeight: '900', marginTop: 5 }}>{formatStorageDecimal(usedBytes)}</Text>
                    <Text style={{ color: t.textMuted, fontSize: 11, marginTop: 2 }}>Current stored data · {overview.complete ? 'full inventory' : 'partial scan'}</Text>
                  </View>
                  <View style={[s.usagePill, { backgroundColor: t.successSoft }]}>
                    <Text style={{ color: t.success, fontSize: 11, fontWeight: '900' }}>{usedPercent.toFixed(1)}% used</Text>
                  </View>
                </View>
                <View style={[s.progressTrack, { backgroundColor: t.border }]}>
                  <View style={[s.progressFill, { width: (usedPercent + '%') as `${number}%`, backgroundColor: t.success }]} />
                </View>
                <View style={s.usageBalances}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.textMuted, fontSize: 10 }}>Included monthly allowance</Text>
                    <Text style={{ color: t.text, fontSize: 14, fontWeight: '800', marginTop: 3 }}>10.00 GB</Text>
                  </View>
                  <View style={{ flex: 1, alignItems: 'flex-end' }}>
                    <Text style={{ color: t.textMuted, fontSize: 10 }}>Approx. remaining</Text>
                    <Text style={{ color: t.success, fontSize: 17, fontWeight: '900', marginTop: 3 }}>{formatStorageDecimal(remainingBytes)}</Text>
                  </View>
                </View>
                <Text style={{ color: t.textMuted, fontSize: 9, lineHeight: 14, marginTop: 10 }}>
                  Based on the 10 GB-month R2 free allowance and this inventory snapshot. Cloudflare calculates billable storage using average daily usage; request usage (Class A/B) is not exposed by this inventory endpoint.
                </Text>
              </View>
            );
          })()}
          <Text style={{ color: t.textMuted, fontSize: 10, marginTop: 8 }}>
            {overview.complete ? 'Full bucket inventory' : 'Scan capped at ' + overview.scanLimit.toLocaleString() + ' objects; totals shown are partial'} · refreshed {new Date(overview.refreshedAt).toLocaleString()}
          </Text>

          <ModeratorSearchBox
            value={query}
            onChangeText={setQuery}
            placeholder="Search objects by key"
            accessibilityLabel="Search R2 objects by key"
          />

          {searching ? <>
            <View style={s.listHead}>
              <Text style={[s.heading, { color: t.text }]}>Search results</Text>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>{countLabel(matches.length, 'object')}</Text>
            </View>
            {matches.length === 0 ? <Text style={{ color: t.textMuted, fontSize: 13 }}>No objects match this search.</Text> : matches.map((object) => <ObjectCard key={object.key} object={object} />)}
          </> : <>
            <View style={s.listHead}>
              <Text style={[s.heading, { color: t.text }]}>Days</Text>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>{countLabel(days.length, 'day')} · newest first</Text>
            </View>
            {days.length === 0 ? <Text style={{ color: t.textMuted, fontSize: 13 }}>No objects in this bucket.</Text> : days.map((day) => (
              <Pressable
                key={day.key}
                onPress={() => router.push(`/moderator/r2-day?date=${encodeURIComponent(day.key)}` as never)}
                accessibilityRole="button"
                accessibilityLabel={`${day.label}: ${countLabel(day.count, 'object')}, ${formatCompactBytes(day.size)}`}
                style={[s.folderRow, { backgroundColor: t.surface, borderColor: t.border }]}>
                <Text style={[s.folderTitle, { color: t.text }]}>
                  {day.label} · {countLabel(day.count, 'object')} · {formatCompactBytes(day.size)}
                </Text>
                <Text style={{ color: t.textMuted, fontSize: 22 }}>›</Text>
              </Pressable>
            ))}
          </>}
        </> : inventory && !overview?.available ? <Text style={{ color: t.danger, fontSize: 12, marginTop: 10 }}>The Worker has no active R2 FILES binding.</Text> : null}

        <Text style={{ color: t.textMuted, fontSize: 9, lineHeight: 14, marginTop: 18 }}>
          Inventory only. Object contents are never downloaded, and this screen cannot upload, overwrite, or delete files.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function ObjectCard({ object }: { object: R2Object }) {
  const t = useTheme();
  return (
    <View style={[s.objectCard, { borderColor: t.border, backgroundColor: t.surface }]}>
      <Text selectable numberOfLines={2} style={{ color: t.text, fontSize: 11, fontWeight: '800' }}>{object.key}</Text>
      <Text style={{ color: t.textMuted, fontSize: 10, marginTop: 4 }}>
        {formatBytes(object.size)} · {object.contentType || 'Unknown type'} · {object.uploaded ? new Date(object.uploaded).toLocaleString() : 'Date unavailable'}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 16, paddingBottom: 48 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  refresh: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 12, minHeight: 40, justifyContent: 'center' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 12, marginBottom: 4 },
  stat: { flexGrow: 1, flexBasis: '47%', borderWidth: 1, borderRadius: 13, padding: 14, minHeight: 78 },
  usageCard: { borderWidth: 1, borderRadius: 13, padding: 12, marginTop: 12 },
  usageTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  usagePill: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6 },
  progressTrack: { height: 9, borderRadius: 8, overflow: 'hidden', marginTop: 14 },
  progressFill: { height: 9, borderRadius: 8 },
  usageBalances: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  heading: { fontSize: 17, fontWeight: '900' },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 10 },
  folderRow: { minHeight: 66, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  folderTitle: { flex: 1, fontSize: 13, fontWeight: '800', lineHeight: 18 },
  objectCard: { borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 7 },
  error: { borderWidth: 1, borderRadius: 10, padding: 12, marginVertical: 10 },
});
