import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { useTheme } from '@/lib/theme';

const links = [
  { title: 'Characters', subtitle: 'View and manage AI character profiles and posts', icon: '◉', route: '/studio/characters' },
  { title: 'AI content moderation', subtitle: 'Review sensitive photos and videos flagged by AI', icon: '✦', route: '/moderator/ai' },
  { title: 'Comment protection', subtitle: 'Pending queue, hidden comments, reports, violations and appeals', icon: '◇', route: '/moderator/comments' },
  { title: 'Reports inbox', subtitle: 'Review reports and evidence', icon: '⚑', route: '/moderator/reports', key: 'open' },
  { title: 'User investigations', subtitle: 'Account profiles and report history', icon: '◉', route: '/moderator/users' },
  { title: 'Verified requests', subtitle: 'Approve or reject public verification applications', icon: '✓', route: '/moderator/verified' },
  { title: 'Account appeals', subtitle: 'Review disabled-account appeals and restore access', icon: '⚖', route: '/moderator/account-appeals' },
  { title: 'Moderation audit log', subtitle: 'Review every moderator decision', icon: '▤', route: '/moderator/activity' },
  { title: 'Login & security activity', subtitle: 'Available security telemetry', icon: '⌁', route: '/moderator/login-activity' },
];

const statCards = [
  { key: 'open', label: 'Open reports', filter: 'open' },
  { key: 'reviewing', label: 'In review', filter: 'reviewing' },
  { key: 'urgent', label: 'Urgent', filter: 'urgent', danger: true },
  { key: 'resolved', label: 'Resolved', filter: 'resolved' },
  { key: 'ai_pending', label: 'AI review', filter: 'ai_pending' },
  { key: 'ai_blocked', label: 'AI blocked', filter: 'ai_blocked', danger: true },
] as const;

type Overview = {
  is_admin?: boolean;
  counts?: Record<string, number>;
  recent_reports?: Array<{
    id: string;
    reason?: string;
    content_type?: string;
    status?: string;
    priority?: string;
    target_username?: string;
  }>;
};

export default function ModeratorHome() {
  const theme = useTheme();
  const router = useRouter();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (asRefresh = false) => {
    if (asRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const next = await apiRequest<Overview>('/api/moderation/overview');
      setData(next);
      setError('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Access denied');
      setData(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const openFilter = (filter: string) => {
    router.push({ pathname: '/moderator/reports', params: { status: filter } } as never);
  };

  return (
    <SafeAreaView style={[s.screen, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
            tintColor={theme.accent}
            colors={[theme.accent]}
          />
        }>
        <Text style={[s.eyebrow, { color: theme.accent }]}>ESOGRAM TRUST & SAFETY</Text>
        <Text style={[s.title, { color: theme.text }]}>Moderator Center</Text>
        <Text style={[s.sub, { color: theme.textMuted }]}>
          Review reports, investigate accounts and record enforcement decisions.
        </Text>

        {loading ? (
          <ActivityIndicator color={theme.accent} style={{ margin: 24 }} />
        ) : error ? (
          <View style={{ marginVertical: 18 }}>
            <Text style={{ color: theme.danger, fontWeight: '800', fontSize: 16 }}>Access denied</Text>
            <Text style={{ color: theme.textMuted, marginTop: 6 }}>{error}</Text>
            <Pressable
              onPress={() => void load()}
              accessibilityRole="button"
              accessibilityLabel="Retry loading Moderator Center"
              style={[s.retry, { borderColor: theme.border }]}>
              <Text style={{ color: theme.accent, fontWeight: '800' }}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={s.stats}>
              {statCards.map((card) => (
                <Pressable
                  key={card.key}
                  onPress={() => openFilter(card.filter)}
                  accessibilityRole="button"
                  accessibilityLabel={`${card.label}: ${data?.counts?.[card.key] ?? 0}. Open filtered reports`}
                  style={[s.stat, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <Text style={[s.value, { color: 'danger' in card && card.danger ? theme.danger : theme.text }]}>
                    {data?.counts?.[card.key] ?? 0}
                  </Text>
                  <Text style={[s.label, { color: theme.textMuted }]}>{card.label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={[s.section, { color: theme.text }]}>Moderation tools</Text>
            {links.map((item) => (
              <Pressable
                key={item.route}
                onPress={() =>
                  router.push(
                    (item.key
                      ? { pathname: item.route, params: { status: item.key } }
                      : item.route) as never
                  )
                }
                style={[s.link, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={s.icon}>{item.icon}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[s.linkTitle, { color: theme.text }]}>{item.title}</Text>
                  <Text style={[s.linkSub, { color: theme.textMuted }]}>{item.subtitle}</Text>
                </View>
                <Text style={{ color: theme.textMuted, fontSize: 22 }}>›</Text>
              </Pressable>
            ))}
            {data?.is_admin && (
              <Pressable
                onPress={() => router.push('/moderator/ads' as never)}
                style={[s.link, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={s.icon}>▣</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[s.linkTitle, { color: theme.text }]}>Esogram Ads Manager</Text>
                  <Text style={[s.linkSub, { color: theme.textMuted }]}>
                    Create and manage sponsored Reels and feed campaigns
                  </Text>
                </View>
                <Text style={{ color: theme.textMuted, fontSize: 22 }}>›</Text>
              </Pressable>
            )}
            {data?.is_admin && (
              <Pressable
                onPress={() => router.push('/moderator/team' as never)}
                style={[s.link, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={s.icon}>✚</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[s.linkTitle, { color: theme.text }]}>Manage moderators</Text>
                  <Text style={[s.linkSub, { color: theme.textMuted }]}>Add or remove moderators by email</Text>
                </View>
                <Text style={{ color: theme.textMuted, fontSize: 22 }}>›</Text>
              </Pressable>
            )}

                        {data?.is_admin && <LiveD1Panel />}
            {data?.is_admin && <LiveR2Panel />}

            <Text style={[s.section, { color: theme.text }]}>Recent reports</Text>
            {(data?.recent_reports ?? []).length === 0 ? (
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>No reports yet.</Text>
            ) : (
              (data?.recent_reports ?? []).map((r) => (
                <Pressable
                  key={r.id}
                  onPress={() => router.push(`/moderator/report/${encodeURIComponent(r.id)}` as never)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open report ${r.reason || ''} for ${r.target_username || 'unknown user'}`}
                  style={[s.report, { borderBottomColor: theme.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.linkTitle, { color: theme.text }]}>
                      {String(r.reason || 'report').replaceAll('_', ' ')} · {r.content_type}
                    </Text>
                    <Text style={[s.linkSub, { color: theme.textMuted }]}>
                      @{r.target_username || 'Unknown user'} · {r.status}
                    </Text>
                  </View>
                  <Text style={{ color: r.priority === 'high' ? theme.danger : theme.textMuted }}>
                    {r.priority === 'high' ? 'HIGH' : '›'}
                  </Text>
                </Pressable>
              ))
            )}
          </>
        )}

        <Text style={[s.foot, { color: theme.textMuted }]}>
          Access is restricted by the Worker. Sensitive access and moderation decisions must be audited.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}


type LiveD1Overview = {
  database: string;
  source: string;
  tableCount: number;
  tables: string[];
  storageBytes: number;
  pageCount: number;
  pageSizeBytes: number;
  refreshedAt: string;
};
type LiveD1Table = {
  table: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  limit: number;
};

function LiveD1Panel() {
  const theme = useTheme();
  const [overview, setOverview] = useState<LiveD1Overview | null>(null);
  const [selected, setSelected] = useState('');
  const [tableData, setTableData] = useState<LiveD1Table | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest<LiveD1Overview>('/api/admin/database/overview');
      setOverview(result);
      setError('');
      if (selected && !result.tables.includes(selected)) {
        setSelected('');
        setTableData(null);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load live D1 information');
    } finally {
      setLoading(false);
    }
  }, [selected]);

  const openTable = async (name: string) => {
    setSelected(name);
    setTableData(null);
    setError('');
    try {
      const result = await apiRequest<LiveD1Table>('/api/admin/database/tables/' + encodeURIComponent(name));
      setTableData(result);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not read this table');
    }
  };

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const formatBytes = (bytes: number) => {
    if (!Number.isFinite(bytes) || bytes < 0) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  return (
    <View style={[s.d1Panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={s.d1Header}>
        <View style={{ flex: 1 }}>
          <Text style={[s.d1Title, { color: theme.text }]}>Live Esogram D1</Text>
          <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 3 }}>Production database · read-only</Text>
        </View>
        <Pressable onPress={() => void load()} accessibilityRole="button" accessibilityLabel="Refresh live D1 data" style={[s.d1Refresh, { borderColor: theme.border }]}>
          <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 12 }}>Refresh</Text>
        </Pressable>
      </View>
      {loading && !overview ? <ActivityIndicator color={theme.accent} style={{ margin: 18 }} /> : null}
      {!!error && <Text style={{ color: theme.danger, fontSize: 12, marginTop: 8 }}>{error}</Text>}
      {overview ? <>
        <View style={s.d1Stats}>
          {[
            { label: 'Tables', value: String(overview.tableCount) },
            { label: 'Database size', value: formatBytes(overview.storageBytes) },
            { label: 'Pages', value: overview.pageCount.toLocaleString() },
            { label: 'Page size', value: formatBytes(overview.pageSizeBytes) },
          ].map((item) => <View key={item.label} style={[s.d1Stat, { borderColor: theme.border }]}>
            <Text style={{ color: theme.text, fontSize: 18, fontWeight: '900' }}>{item.value}</Text>
            <Text style={{ color: theme.textMuted, fontSize: 10, marginTop: 3 }}>{item.label}</Text>
          </View>)}
        </View>
        <Text style={{ color: theme.textMuted, fontSize: 10, marginTop: 8 }}>
          Cloudflare D1 · {overview.database} · Updated {new Date(overview.refreshedAt).toLocaleString()}
        </Text>
        <Text style={[s.d1Heading, { color: theme.text }]}>Tables</Text>
        <View style={s.d1Tables}>
          {overview.tables.map((name) => <Pressable key={name} onPress={() => void openTable(name)} style={[s.d1TableButton, { backgroundColor: selected === name ? theme.accent : theme.background, borderColor: selected === name ? theme.accent : theme.border }]}>
            <Text numberOfLines={1} style={{ flex: 1, color: selected === name ? theme.onAccent : theme.text, fontSize: 11, fontWeight: '700' }}>{name}</Text>
          </Pressable>)}
        </View>
        {selected ? <View style={{ marginTop: 12 }}>
          <Text style={[s.d1Heading, { color: theme.text }]}>{selected}</Text>
          {!tableData ? <ActivityIndicator color={theme.accent} style={{ margin: 12 }} /> : <>
            <Text style={{ color: theme.textMuted, fontSize: 10, marginBottom: 8 }}>{tableData.rowCount} rows returned · maximum {tableData.limit} · read-only</Text>
            {tableData.rows.length === 0 ? <Text style={{ color: theme.textMuted, fontSize: 12 }}>No rows found.</Text> : tableData.rows.map((row, index) => <View key={String(row.id ?? index)} style={[s.d1Record, { borderColor: theme.border, backgroundColor: theme.background }]}>
              <Text style={{ color: theme.accent, fontSize: 9, fontWeight: '900', marginBottom: 6 }}>RECORD {index + 1}</Text>
              {tableData.columns.map((column) => <View key={column} style={s.d1Field}>
                <Text style={{ color: theme.textMuted, fontSize: 9, width: '34%' }}>{column}</Text>
                <Text selectable style={{ color: theme.text, fontSize: 10, flex: 1 }}>{row[column] == null ? '—' : typeof row[column] === 'object' ? JSON.stringify(row[column]) : String(row[column])}</Text>
              </View>)}
            </View>)}
          </>}
        </View> : null}
      </> : null}
      <Text style={{ color: theme.textMuted, fontSize: 9, lineHeight: 14, marginTop: 14 }}>
        Credential-like columns are hidden. No arbitrary SQL or database writes are available here. Cloudflare billing usage totals are separate from these database metrics.
      </Text>
    </View>
  );
}


type LiveR2Object = {
  key: string;
  size: number;
  uploaded: string | null;
  etag: string | null;
  contentType: string | null;
  storageClass: string;
};
type LiveR2Overview = {
  bucket: string;
  binding: string;
  available: boolean;
  objectCount: number;
  storageBytes: number;
  pagesScanned: number;
  scanLimit: number;
  complete: boolean;
  hasMore: boolean;
  refreshedAt: string;
};
type LiveR2Page = { objects: LiveR2Object[]; truncated: boolean; cursor: string | null };

function LiveR2Panel() {
  const theme = useTheme();
  const [overview, setOverview] = useState<LiveR2Overview | null>(null);
  const [objects, setObjects] = useState<LiveR2Object[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [summary, page] = await Promise.all([
        apiRequest<LiveR2Overview>('/api/admin/storage/r2'),
        apiRequest<LiveR2Page>('/api/admin/storage/r2/objects'),
      ]);
      setOverview(summary);
      setObjects(page.objects ?? []);
      setCursor(page.cursor);
      setHasMore(Boolean(page.truncated));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load R2 storage');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await apiRequest<LiveR2Page>('/api/admin/storage/r2/objects?cursor=' + encodeURIComponent(cursor));
      setObjects((current) => [...current, ...(page.objects ?? [])]);
      setCursor(page.cursor);
      setHasMore(Boolean(page.truncated));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load more R2 objects');
    } finally {
      setLoadingMore(false);
    }
  };

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const formatBytes = (bytes: number) => {
    if (!Number.isFinite(bytes) || bytes < 0) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  };

  return (
    <View style={[s.d1Panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={s.d1Header}>
        <View style={{ flex: 1 }}>
          <Text style={[s.d1Title, { color: theme.text }]}>R2 Object Storage</Text>
          <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 3 }}>Cloudflare R2 · {overview?.bucket ?? 'esogram'} bucket · read-only</Text>
        </View>
        <Pressable onPress={() => void load()} accessibilityRole="button" accessibilityLabel="Refresh R2 storage" style={[s.d1Refresh, { borderColor: theme.border }]}>
          <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 12 }}>Refresh</Text>
        </Pressable>
      </View>
      {loading && !overview ? <ActivityIndicator color={theme.accent} style={{ margin: 18 }} /> : null}
      {!!error && <Text style={{ color: theme.danger, fontSize: 12, marginTop: 8 }}>{error}</Text>}
      {overview?.available ? <>
        <View style={s.d1Stats}>
          <View style={[s.d1Stat, { borderColor: theme.border }]}>
            <Text style={{ color: theme.text, fontSize: 18, fontWeight: '900' }}>{overview.objectCount.toLocaleString()}{overview.complete ? '' : '+'}</Text>
            <Text style={{ color: theme.textMuted, fontSize: 10, marginTop: 3 }}>{overview.complete ? 'Objects' : 'Objects scanned'}</Text>
          </View>
          <View style={[s.d1Stat, { borderColor: theme.border }]}>
            <Text style={{ color: theme.text, fontSize: 18, fontWeight: '900' }}>{formatBytes(overview.storageBytes)}</Text>
            <Text style={{ color: theme.textMuted, fontSize: 10, marginTop: 3 }}>{overview.complete ? 'Stored object data' : 'Scanned object data'}</Text>
          </View>
        </View>
        {(() => {
          const includedBytes = 10_000_000_000;
          const usedBytes = Math.max(0, overview.storageBytes);
          const remainingBytes = Math.max(0, includedBytes - usedBytes);
          const usedPercent = Math.min(100, (usedBytes / includedBytes) * 100);
          const decimalBytes = (bytes: number) => {
            if (bytes < 1_000_000) return (bytes / 1_000).toFixed(1) + ' KB';
            if (bytes < 1_000_000_000) return (bytes / 1_000_000).toFixed(2) + ' MB';
            return (bytes / 1_000_000_000).toFixed(2) + ' GB';
          };
          return (
            <View style={[s.r2UsageCard, { backgroundColor: theme.background, borderColor: theme.border }]}>
              <View style={s.r2UsageTop}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 }}>STORAGE USAGE</Text>
                  <Text style={{ color: theme.text, fontSize: 27, fontWeight: '900', marginTop: 5 }}>{decimalBytes(usedBytes)}</Text>
                  <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 2 }}>Current stored data · {overview.complete ? 'full inventory' : 'partial scan'}</Text>
                </View>
                <View style={[s.r2UsagePill, { backgroundColor: '#16A34A1A' }]}>
                  <Text style={{ color: '#16A34A', fontSize: 11, fontWeight: '900' }}>{usedPercent.toFixed(1)}% used</Text>
                </View>
              </View>
              <View style={[s.r2ProgressTrack, { backgroundColor: theme.border }]}>
                <View style={[s.r2ProgressFill, { width: (usedPercent + '%') as `${number}%` }]} />
              </View>
              <View style={s.r2UsageBalances}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.textMuted, fontSize: 10 }}>Included monthly allowance</Text>
                  <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800', marginTop: 3 }}>10.00 GB</Text>
                </View>
                <View style={{ flex: 1, alignItems: 'flex-end' }}>
                  <Text style={{ color: theme.textMuted, fontSize: 10 }}>Approx. remaining</Text>
                  <Text style={{ color: '#16A34A', fontSize: 17, fontWeight: '900', marginTop: 3 }}>{decimalBytes(remainingBytes)}</Text>
                </View>
              </View>
              <Text style={{ color: theme.textMuted, fontSize: 9, lineHeight: 14, marginTop: 10 }}>
                Based on the 10 GB-month R2 free allowance and this inventory snapshot. Cloudflare calculates billable storage using average daily usage; request usage (Class A/B) is not exposed by this inventory endpoint.
              </Text>
            </View>
          );
        })()}
        <Text style={{ color: theme.textMuted, fontSize: 10, marginTop: 8 }}>
          {overview.complete ? 'Full bucket inventory' : 'Scan capped at ' + overview.scanLimit.toLocaleString() + ' objects; totals shown are partial'} · refreshed {new Date(overview.refreshedAt).toLocaleString()}
        </Text>
        <Text style={[s.d1Heading, { color: theme.text }]}>Stored objects</Text>
        {objects.length === 0 ? <Text style={{ color: theme.textMuted, fontSize: 12 }}>No objects found in this bucket.</Text> : objects.map((object) => <View key={object.key} style={[s.d1Record, { borderColor: theme.border, backgroundColor: theme.background }]}>
          <Text selectable numberOfLines={2} style={{ color: theme.text, fontSize: 11, fontWeight: '800' }}>{object.key}</Text>
          <Text style={{ color: theme.textMuted, fontSize: 10, marginTop: 4 }}>
            {formatBytes(object.size)} · {object.contentType || 'Unknown type'} · {object.uploaded ? new Date(object.uploaded).toLocaleString() : 'Date unavailable'}
          </Text>
        </View>)}
        {hasMore ? <Pressable onPress={() => void loadMore()} disabled={loadingMore} style={[s.d1Refresh, { borderColor: theme.border, alignSelf: 'center', marginTop: 8, minWidth: 130, alignItems: 'center' }]}>
          {loadingMore ? <ActivityIndicator color={theme.accent} /> : <Text style={{ color: theme.accent, fontWeight: '800', fontSize: 12 }}>Load more objects</Text>}
        </Pressable> : null}
      </> : overview && !overview.available ? <Text style={{ color: theme.danger, fontSize: 12, marginTop: 10 }}>The Worker has no active R2 FILES binding.</Text> : null}
      <Text style={{ color: theme.textMuted, fontSize: 9, lineHeight: 14, marginTop: 14 }}>
        Inventory only. Object contents are never downloaded, and this panel cannot upload, overwrite, or delete files. Storage totals are scanned from the bucket and capped at {overview?.scanLimit?.toLocaleString() ?? '5,000'} objects per refresh.
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 18, paddingBottom: 40 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.6 },
  title: { fontSize: 28, fontWeight: '900', marginTop: 8 },
  sub: { fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 20 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 4 },
  stat: { flexGrow: 1, flexBasis: '47%', borderWidth: 1, borderRadius: 14, padding: 15, minHeight: 86 },
  value: { fontSize: 25, fontWeight: '900' },
  label: { fontSize: 12, marginTop: 4 },
  retry: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, marginTop: 12 },
  section: { fontSize: 17, fontWeight: '800', marginTop: 25, marginBottom: 12 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, borderRadius: 13, borderWidth: 1, marginBottom: 9, minHeight: 70 },
  icon: { fontSize: 23, width: 30, textAlign: 'center' },
  linkTitle: { fontSize: 14, fontWeight: '800' },
  linkSub: { fontSize: 12, marginTop: 4 },
  report: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  foot: { fontSize: 11, lineHeight: 16, marginTop: 24 },
  r2UsageCard: { borderWidth: 1, borderRadius: 13, padding: 12, marginTop: 12 },
  r2UsageTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  r2UsagePill: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6 },
  r2ProgressTrack: { height: 9, borderRadius: 8, overflow: 'hidden', marginTop: 14 },
  r2ProgressFill: { height: 9, borderRadius: 8, backgroundColor: '#16A34A' },
  r2UsageBalances: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  d1Panel: { borderWidth: 1, borderRadius: 15, padding: 14, marginTop: 14 },
  d1Header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  d1Title: { fontSize: 17, fontWeight: '900' },
  d1Refresh: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 8 },
  d1Stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 13 },
  d1Stat: { flexGrow: 1, flexBasis: '46%', borderWidth: 1, borderRadius: 10, padding: 10 },
  d1Heading: { fontSize: 13, fontWeight: '900', marginTop: 16, marginBottom: 8 },
  d1Tables: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  d1TableButton: { width: '48%', minHeight: 36, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, justifyContent: 'center' },
  d1Record: { borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 7 },
  d1Field: { flexDirection: 'row', gap: 7, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#77777744' },
});
