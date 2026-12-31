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
  { title: 'Characters', subtitle: 'View and manage AI character profiles and posts', icon: '◉', route: '/studio' },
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
};

type AiCreditBudget = {
  aiCredits: number;
  totalEarned: number;
  updatedAt: string | null;
  allocation: { userPercent: number; adminPercent: number };
};

export default function ModeratorHome() {
  const theme = useTheme();
  const router = useRouter();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [aiBudget, setAiBudget] = useState<AiCreditBudget | null>(null);

  const load = useCallback(async (asRefresh = false) => {
    if (asRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const next = await apiRequest<Overview>('/api/moderation/overview');
      setData(next);
      if (next.is_admin) {
        const budget = await apiRequest<AiCreditBudget>('/api/admin/ai-credit-budget').catch(() => null);
        setAiBudget(budget);
      } else {
        setAiBudget(null);
      }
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
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={{ alignSelf: 'flex-start', paddingVertical: 8 }}>
          <Text style={{ color: theme.accent, fontWeight: '700' }}>‹ Back</Text>
        </Pressable>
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

            {data?.is_admin && aiBudget ? (
              <View style={[s.budgetCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[s.budgetEyebrow, { color: theme.accent }]}>REWARDED AI CREDITS</Text>
                <Text style={[s.budgetValue, { color: theme.text }]}>{aiBudget.aiCredits.toLocaleString()}</Text>
                <Text style={[s.linkSub, { color: theme.textMuted }]}>Admin AI budget available</Text>
                <View style={s.budgetSplit}>
                  <Text style={[s.budgetSplitText, { color: theme.textMuted }]}>50% user wallet</Text>
                  <Text style={[s.budgetSplitText, { color: theme.textMuted }]}>50% Admin budget</Text>
                </View>
                <Text style={[s.budgetFoot, { color: theme.textMuted }]}>Total Admin credits earned: {aiBudget.totalEarned.toLocaleString()}</Text>
              </View>
            ) : null}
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
            {data?.is_admin && (
              <Pressable
                onPress={() => router.push('/moderator/cloudflare-database' as never)}
                accessibilityRole="button"
                accessibilityLabel="Cloudflare Database: Live D1 tables and R2 object storage"
                style={[s.link, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={s.icon}>☁</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[s.linkTitle, { color: theme.text }]}>Cloudflare Database</Text>
                  <Text style={[s.linkSub, { color: theme.textMuted }]}>Live D1 tables and R2 object storage</Text>
                </View>
                <Text style={{ color: theme.textMuted, fontSize: 22 }}>›</Text>
              </Pressable>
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
  budgetCard: { borderWidth: 1, borderRadius: 14, padding: 16, marginTop: 18 },
  budgetEyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  budgetValue: { fontSize: 30, fontWeight: '900', marginTop: 7 },
  budgetSplit: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 },
  budgetSplitText: { fontSize: 11, fontWeight: '700' },
  budgetFoot: { fontSize: 11, marginTop: 8 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, borderRadius: 13, borderWidth: 1, marginBottom: 9, minHeight: 70 },
  icon: { fontSize: 23, width: 30, textAlign: 'center' },
  linkTitle: { fontSize: 14, fontWeight: '800' },
  linkSub: { fontSize: 12, marginTop: 4 },
  foot: { fontSize: 11, lineHeight: 16, marginTop: 24 },
});
