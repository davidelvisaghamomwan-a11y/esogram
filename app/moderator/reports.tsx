import { useCallback, useEffect, useState } from 'react';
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
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { useTheme } from '@/lib/theme';

export type ReportRow = {
  id: string;
  source?: 'report' | 'ai';
  reason?: string;
  content_type?: string;
  content_id?: string;
  priority?: string;
  target_user_id?: string | null;
  target_username?: string | null;
  reporter_username?: string | null;
  status?: string;
  details?: string;
  created_at?: string;
  updated_at?: string;
  media_type?: string;
  category?: string;
  score?: number;
};

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'reviewing', label: 'In review' },
  { key: 'urgent', label: 'Urgent' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'dismissed', label: 'Dismissed' },
  { key: 'ai_pending', label: 'AI review' },
  { key: 'ai_blocked', label: 'AI blocked' },
] as const;

const EMPTY_TEXT: Record<string, string> = {
  all: 'No reports yet.',
  open: 'No open reports',
  reviewing: 'No reports in review',
  urgent: 'No urgent reports',
  resolved: 'No resolved reports',
  dismissed: 'No dismissed reports',
  ai_pending: 'No AI-flagged pending reports',
  ai_blocked: 'No AI-blocked reports',
};

export default function Reports() {
  const t = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ status?: string }>();
  const paramStatus = typeof params.status === 'string' ? params.status : 'all';
  const [filter, setFilter] = useState(paramStatus);
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (FILTERS.some((item) => item.key === paramStatus)) setFilter(paramStatus);
  }, [paramStatus]);

  const load = useCallback(
    async (asRefresh = false) => {
      if (asRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const data = await apiRequest<{ reports?: ReportRow[] }>(
          '/api/moderation/reports?status=' + encodeURIComponent(filter)
        );
        setRows(data.reports || []);
        setError('');
      } catch (e: unknown) {
        setRows([]);
        setError(e instanceof Error ? e.message : 'Could not load reports');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [filter]
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const openReport = (row: ReportRow) => {
    router.push({
      pathname: `/moderator/report/${encodeURIComponent(row.id)}` as never,
      params: { source: row.source || 'report' },
    } as never);
  };

  return (
    <SafeAreaView style={[s.screen, { backgroundColor: t.background }]}>
      <ScrollView
        contentContainerStyle={s.body}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
            tintColor={t.accent}
            colors={[t.accent]}
          />
        }>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: t.accent, fontWeight: '700' }}>‹ Back to Moderator Center</Text>
        </Pressable>
        <Text style={[s.title, { color: t.text }]}>Reports inbox</Text>
        <View style={s.filters}>
          {FILTERS.map((item) => (
            <Pressable
              key={item.key}
              onPress={() => setFilter(item.key)}
              accessibilityRole="button"
              accessibilityLabel={`Show ${item.label}`}
              style={[
                s.filter,
                { backgroundColor: filter === item.key ? t.accent : t.surface, borderColor: t.border },
              ]}>
              <Text
                style={{
                  color: filter === item.key ? t.onAccent : t.text,
                  fontSize: 11,
                  fontWeight: '700',
                }}>
                {item.label.toUpperCase()}
              </Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <ActivityIndicator color={t.accent} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={{ color: t.danger, marginTop: 24 }}>{error}</Text>
        ) : rows.length === 0 ? (
          <Text style={{ color: t.textMuted, marginTop: 24 }}>{EMPTY_TEXT[filter] || 'No reports'}</Text>
        ) : (
          rows.map((r) => (
            <Pressable
              key={r.id}
              onPress={() => openReport(r)}
              accessibilityRole="button"
              accessibilityLabel={`Open report by ${r.reporter_username || 'unknown'} for ${r.target_username || 'unknown user'}`}
              style={[s.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <View style={s.row}>
                <Text style={[s.reason, { color: t.text }]}>
                  {String(r.reason || 'report').replaceAll('_', ' ').toUpperCase()} · {r.content_type}
                </Text>
                <Text
                  style={{
                    color: r.priority === 'high' ? t.danger : t.textMuted,
                    fontSize: 10,
                    fontWeight: '800',
                  }}>
                  {String(r.priority || 'normal').toUpperCase()}
                </Text>
              </View>
              <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 8 }}>
                Reported account: @{r.target_username || 'Not specified'}
              </Text>
              <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 3 }}>
                Reporter: {r.source === 'ai' ? 'AI scan' : `@${r.reporter_username || 'Unknown'}`} · {r.status}
              </Text>
              {r.created_at ? (
                <Text style={{ color: t.textMuted, fontSize: 11, marginTop: 4 }}>
                  {new Date(r.created_at).toLocaleString()}
                </Text>
              ) : null}
              <Text style={{ color: t.text, fontSize: 13, marginTop: 9 }} numberOfLines={2}>
                {r.details || 'No additional explanation supplied.'}
              </Text>
              <Text style={{ color: t.accent, fontSize: 11, fontWeight: '800', marginTop: 9 }}>
                Open report ›
              </Text>
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 26, fontWeight: '900', marginTop: 14, marginBottom: 15 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  filter: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 20, borderWidth: 1 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  reason: { fontSize: 13, fontWeight: '900', flexShrink: 1 },
});
