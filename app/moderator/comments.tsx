/**
 * Comment protection — /moderator/comments
 *
 * Pending, blocked, hidden and reported comments plus temporary-restriction
 * appeals. Every action is authorized and audited by the Worker.
 */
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
import { useFocusEffect } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { useTheme } from '@/lib/theme';

type ModerationComment = {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  created_at: string;
  moderation_status: string;
  moderation_category?: string | null;
  moderation_severity?: string | null;
  moderation_confidence?: number | null;
  moderation_provider?: string | null;
  moderation_reason?: string | null;
  moderation_updated_at?: string | null;
  author_username?: string;
  author_email?: string | null;
  category_label?: string;
  open_report_count?: number;
  report_reasons?: string[];
};

type CommentAppeal = {
  id: string;
  user_id: string;
  username?: string | null;
  email?: string | null;
  reason: string;
  status: string;
  created_at: string;
  reviewed_at?: string | null;
  review_note?: string | null;
  enforcement_reason?: string | null;
  enforcement_expires_at?: string | null;
  enforcement_status?: string | null;
};

type UserHistory = {
  user: { id: string; username?: string; email?: string | null };
  events: (Record<string, unknown> & { id: string; action: string; created_at: string; explanation?: string | null })[];
  enforcements: (Record<string, unknown> & { id: string; action: string; reason: string; expires_at?: string | null; status: string; created_at: string })[];
  appeals: (Record<string, unknown> & { id: string; status: string; reason: string; created_at: string })[];
  comments: (Record<string, unknown> & { id: string; body: string; created_at: string; moderation_status?: string })[];
  reports: (Record<string, unknown> & { id: string; reason: string; status: string; created_at: string })[];
};

const FILTERS = [
  { key: 'all', label: 'Queue' },
  { key: 'pending', label: 'Pending' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'hidden', label: 'Auto-hidden' },
  { key: 'reported', label: 'Reported' },
  { key: 'appeals', label: 'Appeals' },
];

export default function CommentProtectionScreen() {
  const theme = useTheme();
  const [filter, setFilter] = useState('all');
  const [comments, setComments] = useState<ModerationComment[]>([]);
  const [appeals, setAppeals] = useState<CommentAppeal[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [history, setHistory] = useState<UserHistory | null>(null);
  const [historyBusy, setHistoryBusy] = useState('');

  const load = useCallback(async (nextFilter = filter, asRefresh = false) => {
    if (asRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      if (nextFilter === 'appeals') {
        const data = await apiRequest<{ appeals?: CommentAppeal[] }>('/api/moderation/comment-appeals?status=pending');
        setAppeals(Array.isArray(data?.appeals) ? data.appeals : []);
        const queue = await apiRequest<{ counts?: Record<string, number> }>('/api/moderation/comments?status=all');
        setCounts(queue?.counts ?? {});
      } else {
        const data = await apiRequest<{ comments?: ModerationComment[]; counts?: Record<string, number> }>(
          `/api/moderation/comments?status=${encodeURIComponent(nextFilter)}`
        );
        setComments(Array.isArray(data?.comments) ? data.comments : []);
        setCounts(data?.counts ?? {});
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Access denied');
      setComments([]);
      setAppeals([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      void load(filter);
    }, [load, filter])
  );

  const chooseFilter = (key: string) => {
    setFilter(key);
    setHistory(null);
    void load(key);
  };

  const act = async (comment: ModerationComment, action: 'approve' | 'restore' | 'remove') => {
    if (busy) return;
    setBusy(`${comment.id}:${action}`);
    try {
      await apiRequest(`/api/moderation/comments/${encodeURIComponent(comment.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      await load(filter);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update comment');
    } finally {
      setBusy('');
    }
  };

  const restrictUser = async (comment: ModerationComment) => {
    if (busy) return;
    setBusy(`${comment.id}:restrict`);
    try {
      await apiRequest(`/api/moderation/users/${encodeURIComponent(comment.user_id)}/enforcement`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'restrict',
          reason: 'Temporary commenting restriction from comment moderation queue',
          duration_hours: 24,
        }),
      });
      await load(filter);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not restrict account');
    } finally {
      setBusy('');
    }
  };

  const decideAppeal = async (appeal: CommentAppeal, decision: 'approve' | 'reject') => {
    if (busy) return;
    setBusy(`${appeal.id}:${decision}`);
    try {
      await apiRequest(`/api/moderation/comment-appeals/${encodeURIComponent(appeal.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      await load('appeals');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not decide appeal');
    } finally {
      setBusy('');
    }
  };

  const openHistory = async (userId: string) => {
    if (historyBusy) return;
    setHistoryBusy(userId);
    try {
      const data = await apiRequest<UserHistory>(`/api/moderation/users/${encodeURIComponent(userId)}/comment-history`);
      setHistory(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load user moderation history');
    } finally {
      setHistoryBusy('');
    }
  };

  const countLabel = (key: string) =>
    key === 'pending' ? counts.pending : key === 'blocked' ? counts.blocked : key === 'hidden' ? counts.hidden : key === 'reported' ? counts.reported : key === 'appeals' ? counts.appeals : undefined;

  return (
    <SafeAreaView style={[s.screen, { backgroundColor: theme.background }]}>
      <ModeratorBackground />
      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load(filter, true)} tintColor={theme.accent} colors={[theme.accent]} />
        }>
        <ModeratorHeader title="Comment protection" />
        <Text style={{ color: theme.textMuted, marginBottom: 12 }}>
          Review hate, harassment, threats and hidden comments. Internal scores and reporter details stay in the moderator view.
        </Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
          {FILTERS.map((item) => {
            const active = filter === item.key;
            const count = countLabel(item.key);
            return (
              <Pressable
                key={item.key}
                onPress={() => chooseFilter(item.key)}
                accessibilityRole="button"
                accessibilityLabel={`${item.label}${count !== undefined ? `, ${count}` : ''}`}
                style={[
                  s.filter,
                  { backgroundColor: active ? theme.accent : theme.surface, borderColor: theme.border },
                ]}>
                <Text style={{ color: active ? '#FFFFFF' : theme.text, fontWeight: '700', fontSize: 12 }}>
                  {item.label}{count !== undefined ? ` ${count}` : ''}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {error ? <Text style={{ color: theme.danger, marginBottom: 10 }}>{error}</Text> : null}
        {loading ? (
          <ActivityIndicator color={theme.accent} style={{ margin: 24 }} />
        ) : filter === 'appeals' ? (
          appeals.length === 0 ? (
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>No pending comment restriction appeals.</Text>
          ) : (
            appeals.map((appeal) => (
              <View key={appeal.id} style={[s.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[s.cardTitle, { color: theme.text }]}>@{appeal.username || appeal.user_id}</Text>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                  {appeal.email || ''} · {new Date(appeal.created_at).toLocaleString()}
                </Text>
                <Text style={{ color: theme.text, marginTop: 8 }}>{appeal.reason}</Text>
                <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 6 }}>
                  Restriction: {appeal.enforcement_reason || 'Temporary comment restriction'}
                  {appeal.enforcement_expires_at ? ` · ends ${new Date(appeal.enforcement_expires_at).toLocaleString()}` : ''}
                </Text>
                <View style={s.actions}>
                  <Pressable
                    disabled={Boolean(busy)}
                    onPress={() => void decideAppeal(appeal, 'approve')}
                    accessibilityRole="button"
                    accessibilityLabel={`Approve appeal of ${appeal.username || appeal.user_id}`}
                    style={[s.action, { backgroundColor: '#16834A', opacity: busy ? 0.6 : 1 }]}>
                    <Text style={s.actionText}>Approve & unrestrict</Text>
                  </Pressable>
                  <Pressable
                    disabled={Boolean(busy)}
                    onPress={() => void decideAppeal(appeal, 'reject')}
                    accessibilityRole="button"
                    accessibilityLabel={`Reject appeal of ${appeal.username || appeal.user_id}`}
                    style={[s.action, { backgroundColor: theme.danger, opacity: busy ? 0.6 : 1 }]}>
                    <Text style={s.actionText}>Reject</Text>
                  </Pressable>
                  <Pressable
                    disabled={Boolean(historyBusy)}
                    onPress={() => void openHistory(appeal.user_id)}
                    accessibilityRole="button"
                    accessibilityLabel={`View moderation history of ${appeal.username || appeal.user_id}`}
                    style={[s.action, { backgroundColor: theme.textMuted }]}>
                    <Text style={s.actionText}>History</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )
        ) : comments.length === 0 ? (
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>No comments in this queue.</Text>
        ) : (
          comments.map((comment) => (
            <View key={comment.id} style={[s.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={s.row}>
                <Text style={[s.cardTitle, { color: theme.text }]}>@{comment.author_username || comment.user_id}</Text>
                <Text style={[s.badge, { color: comment.moderation_status === 'blocked' ? theme.danger : theme.accent }]}>
                  {comment.moderation_status.toUpperCase()}
                </Text>
              </View>
              <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                {comment.author_email || ''} · post {comment.post_id} · {new Date(comment.created_at).toLocaleString()}
              </Text>
              <Text style={{ color: theme.text, marginTop: 8 }}>{comment.body}</Text>
              <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 8 }}>
                {comment.category_label || comment.moderation_category || 'No policy signal'}
                {comment.moderation_severity ? ` · ${comment.moderation_severity}` : ''}
                {typeof comment.moderation_confidence === 'number' ? ` · confidence ${(comment.moderation_confidence * 100).toFixed(0)}%` : ''}
                {comment.moderation_provider ? ` · ${comment.moderation_provider}` : ''}
              </Text>
              {comment.moderation_reason ? (
                <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 4 }}>
                  Moderator explanation: {comment.moderation_reason}
                </Text>
              ) : null}
              {comment.open_report_count ? (
                <Text style={{ color: theme.danger, fontSize: 12, marginTop: 4 }}>
                  {comment.open_report_count} open report(s): {(comment.report_reasons || []).join(', ')}
                </Text>
              ) : null}
              <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 4 }}>
                Status: detected content was flagged for review; it is not a confirmed violation until a moderator approves it.
              </Text>
              <View style={s.actions}>
                {comment.moderation_status !== 'visible' ? (
                  <Pressable
                    disabled={Boolean(busy)}
                    onPress={() => void act(comment, comment.moderation_status === 'hidden' ? 'restore' : 'approve')}
                    accessibilityRole="button"
                    accessibilityLabel={`Restore or approve comment by ${comment.author_username || comment.user_id}`}
                    style={[s.action, { backgroundColor: '#16834A', opacity: busy ? 0.6 : 1 }]}>
                    <Text style={s.actionText}>{comment.moderation_status === 'hidden' ? 'Restore' : 'Approve'}</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  disabled={Boolean(busy)}
                  onPress={() => void act(comment, 'remove')}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove comment by ${comment.author_username || comment.user_id}`}
                  style={[s.action, { backgroundColor: theme.danger, opacity: busy ? 0.6 : 1 }]}>
                  <Text style={s.actionText}>Remove</Text>
                </Pressable>
                <Pressable
                  disabled={Boolean(busy)}
                  onPress={() => void restrictUser(comment)}
                  accessibilityRole="button"
                  accessibilityLabel={`Restrict ${comment.author_username || comment.user_id} for 24 hours`}
                  style={[s.action, { backgroundColor: theme.accent, opacity: busy ? 0.6 : 1 }]}>
                  <Text style={s.actionText}>Restrict 24h</Text>
                </Pressable>
                <Pressable
                  disabled={Boolean(historyBusy)}
                  onPress={() => void openHistory(comment.user_id)}
                  accessibilityRole="button"
                  accessibilityLabel={`View moderation history of ${comment.author_username || comment.user_id}`}
                  style={[s.action, { backgroundColor: theme.textMuted }]}>
                  <Text style={s.actionText}>History</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}

        {history ? (
          <View style={[s.card, { backgroundColor: theme.surface, borderColor: theme.border, marginTop: 14 }]}>
            <View style={s.row}>
              <Text style={[s.cardTitle, { color: theme.text }]}>
                User moderation history: @{history.user.username || history.user.id}
              </Text>
              <Pressable onPress={() => setHistory(null)} accessibilityRole="button" accessibilityLabel="Close user history">
                <Text style={{ color: theme.accent, fontWeight: '700' }}>Close</Text>
              </Pressable>
            </View>
            <Text style={[s.section, { color: theme.textMuted }]}>Violation history ({history.events.length})</Text>
            {history.events.slice(0, 12).map((event) => (
              <Text key={event.id} style={{ color: theme.text, fontSize: 12, marginBottom: 3 }}>
                {new Date(event.created_at).toLocaleString()} · {event.action}
                {event.category ? ` · ${event.category}` : ''}
                {event.severity ? ` (${event.severity})` : ''}
                {event.explanation ? ` — ${event.explanation}` : ''}
              </Text>
            ))}
            <Text style={[s.section, { color: theme.textMuted }]}>Enforcements ({history.enforcements.length})</Text>
            {history.enforcements.slice(0, 8).map((item) => (
              <Text key={item.id} style={{ color: theme.text, fontSize: 12, marginBottom: 3 }}>
                {new Date(item.created_at).toLocaleString()} · {item.action} · {item.status}
                {item.expires_at ? ` · ends ${new Date(item.expires_at).toLocaleString()}` : ''} — {item.reason}
              </Text>
            ))}
            <Text style={[s.section, { color: theme.textMuted }]}>Appeals ({history.appeals.length})</Text>
            {history.appeals.slice(0, 8).map((item) => (
              <Text key={item.id} style={{ color: theme.text, fontSize: 12, marginBottom: 3 }}>
                {new Date(item.created_at).toLocaleString()} · {item.status} — {item.reason}
              </Text>
            ))}
            <Text style={[s.section, { color: theme.textMuted }]}>Reports ({history.reports.length})</Text>
            {history.reports.slice(0, 8).map((item) => (
              <Text key={item.id} style={{ color: theme.text, fontSize: 12, marginBottom: 3 }}>
                {new Date(item.created_at).toLocaleString()} · {item.reason} · {item.status}
              </Text>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, paddingBottom: 48 },
  title: { fontSize: 25, fontWeight: '900', marginBottom: 6 },
  filters: { gap: 8, paddingBottom: 12 },
  filter: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 14, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontSize: 14, fontWeight: '800' },
  badge: { fontSize: 11, fontWeight: '900' },
  section: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', marginTop: 12, marginBottom: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 11 },
  action: { paddingHorizontal: 10, paddingVertical: 9, borderRadius: 8 },
  actionText: { color: '#fff', fontSize: 10, fontWeight: '900' },
});
