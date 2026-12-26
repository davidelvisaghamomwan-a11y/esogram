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
                onPress={() => router.push('/moderator/database' as never)}
                style={[s.link, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={s.icon}>▤</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[s.linkTitle, { color: theme.text }]}>Live Esogram D1</Text>
                  <Text style={[s.linkSub, { color: theme.textMuted }]}>Inspect live production database tables and records</Text>
                </View>
                <Text style={{ color: theme.textMuted, fontSize: 22 }}>›</Text>
              </Pressable>
            )}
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
});
