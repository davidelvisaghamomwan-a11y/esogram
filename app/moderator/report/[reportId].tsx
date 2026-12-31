import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { useTheme } from '@/lib/theme';
import { ModerationDeleteDialog } from '@/components/posts/ModerationDeleteDialog';
import type { ModeratedContentKind } from '@/lib/moderationReasons';

type ReportDetail = {
  id: string;
  source?: 'report' | 'ai';
  reporter_id?: string | null;
  reporter_username?: string | null;
  reporter_email?: string | null;
  target_user_id?: string | null;
  target_username?: string | null;
  target_email?: string | null;
  content_type?: string;
  content_id?: string | null;
  reason?: string;
  details?: string;
  status?: string;
  priority?: string;
  resolution?: string | null;
  assigned_to?: string | null;
  assigned_username?: string | null;
  created_at?: string;
  updated_at?: string;
  category?: string;
  score?: number;
  content_preview?: {
    text?: string;
    media_url?: string | null;
    available?: boolean;
    deleted?: boolean;
    media_type?: string;
  };
};

function kindFor(contentType: string | undefined): ModeratedContentKind {
  if (contentType === 'reel' || contentType === 'comment' || contentType === 'story') return contentType;
  return 'post';
}

export default function ReportDetailScreen() {
  const t = useTheme();
  const params = useLocalSearchParams<{ reportId?: string; source?: string }>();
  const reportId = typeof params.reportId === 'string' ? params.reportId : '';
  const [report, setReport] = useState<ReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [removing, setRemoving] = useState(false);

  const load = useCallback(
    async (asRefresh = false) => {
      if (!reportId) {
        setError('Report not found');
        setLoading(false);
        return;
      }
      if (asRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const data = await apiRequest<{ report: ReportDetail }>(
          `/api/moderation/reports/${encodeURIComponent(reportId)}`
        );
        setReport(data.report);
        setError('');
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Could not load report');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [reportId]
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const patchStatus = async (status: string, note: string) => {
    if (!report) return;
    setBusy(status);
    setError('');
    try {
      if (report.source === 'ai') {
        await apiRequest(`/api/moderation/ai/${encodeURIComponent(report.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            action: status === 'dismissed' ? 'approve' : 'reject',
            note,
          }),
        });
      } else {
        await apiRequest(`/api/moderation/reports/${encodeURIComponent(report.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status, resolution: note }),
        });
      }
      setReport((current) => (current ? { ...current, status } : current));
      await load(true);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Action failed. Try again.');
    } finally {
      setBusy('');
    }
  };

  const enforce = async (action: 'warning' | 'suspend' | 'ban') => {
    if (!report?.target_user_id) return;
    const note = reason.trim();
    if (note.length < 5) {
      setError('Enter a reason of at least five characters before applying an account action.');
      return;
    }
    setBusy(action);
    setError('');
    try {
      await apiRequest(`/api/moderation/users/${encodeURIComponent(report.target_user_id)}/enforcement`, {
        method: 'POST',
        body: JSON.stringify({ action, reason: note }),
      });
      if (report.source === 'ai') {
        await apiRequest(`/api/moderation/ai/${encodeURIComponent(report.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ action: action === 'warning' ? 'approve' : 'reject', note }),
        });
        setReport((current) => (current ? { ...current, status: 'resolved' } : current));
      } else {
        await apiRequest(`/api/moderation/reports/${encodeURIComponent(report.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'resolved', resolution: `${action}: ${note}` }),
        });
        setReport((current) => (current ? { ...current, status: 'resolved', resolution: `${action}: ${note}` } : current));
      }
      setReason('');
      await load(true);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Account action failed. Try again.');
    } finally {
      setBusy('');
    }
  };

  const removeContent = async (moderationReason: string, note?: string) => {
    if (!report?.content_id) return false;
    setBusy('remove');
    setError('');
    try {
      const contentType = report.content_type;
      if (contentType === 'comment') {
        await apiRequest(`/api/comments/${encodeURIComponent(report.content_id)}`, {
          method: 'DELETE',
          body: JSON.stringify({ reason: moderationReason, ...(note ? { note } : {}) }),
        });
      } else if (contentType === 'story') {
        await apiRequest(`/api/stories/${encodeURIComponent(report.content_id)}`, {
          method: 'DELETE',
          body: JSON.stringify({ reason: moderationReason, ...(note ? { note } : {}) }),
        });
      } else {
        await apiRequest(`/api/posts/${encodeURIComponent(report.content_id)}`, {
          method: 'DELETE',
          body: JSON.stringify({ reason: moderationReason, ...(note ? { note } : {}) }),
        });
      }
      if (report.source === 'ai') {
        await apiRequest(`/api/moderation/ai/${encodeURIComponent(report.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ action: 'reject', note: moderationReason }),
        }).catch(() => {});
      } else {
        await apiRequest(`/api/moderation/reports/${encodeURIComponent(report.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'resolved',
            resolution: `Content removed: ${moderationReason}${note ? `. ${note}` : ''}`,
          }),
        });
      }
      setRemoving(false);
      await load(true);
      return true;
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not remove content. Try again.');
      return false;
    } finally {
      setBusy('');
    }
  };

  const status = report?.status || '';
  const isAi = report?.source === 'ai';
  const canRemove =
    Boolean(report?.content_id) && ['post', 'reel', 'comment', 'story'].includes(report?.content_type || '');
  const preview = report?.content_preview;

  return (
    <SafeAreaView style={[s.screen, { backgroundColor: t.background }]}>
      <ModeratorBackground />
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
        <ModeratorHeader title="Report detail" fallback="/moderator/reports" />

        {loading ? (
          <ActivityIndicator color={t.accent} style={{ marginTop: 30 }} />
        ) : !report ? (
          <Text style={{ color: t.danger, marginTop: 24 }}>{error || 'Report not found'}</Text>
        ) : (
          <>
            <Text style={[s.title, { color: t.text }]}>Report detail</Text>

            <View style={[s.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={[s.label, { color: t.textMuted }]}>STATUS</Text>
              <Text style={[s.value, { color: status === 'open' ? t.accent : t.text }]}>
                {String(status || 'unknown').replaceAll('_', ' ').toUpperCase()}
                {report.priority === 'high' ? ' · URGENT' : ''}
              </Text>
              <Text style={[s.meta, { color: t.textMuted }]}>
                Report ID: {report.id}
              </Text>
              {report.created_at ? (
                <Text style={[s.meta, { color: t.textMuted }]}>
                  Reported: {new Date(report.created_at).toLocaleString()}
                </Text>
              ) : null}
              {report.updated_at ? (
                <Text style={[s.meta, { color: t.textMuted }]}>
                  Updated: {new Date(report.updated_at).toLocaleString()}
                </Text>
              ) : null}
            </View>

            <View style={[s.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={[s.label, { color: t.textMuted }]}>REPORTER</Text>
              <Text style={[s.value, { color: t.text }]}>
                {isAi ? 'AI scan' : `@${report.reporter_username || 'Unknown'}`}
              </Text>
              {report.reporter_email ? (
                <Text style={[s.meta, { color: t.textMuted }]}>{report.reporter_email}</Text>
              ) : null}

              <Text style={[s.label, { color: t.textMuted, marginTop: 16 }]}>REPORTED USER</Text>
              <Text style={[s.value, { color: t.text }]}>
                @{report.target_username || 'Not specified'}
              </Text>
              {report.target_email ? (
                <Text style={[s.meta, { color: t.textMuted }]}>{report.target_email}</Text>
              ) : null}
              {report.target_user_id ? (
                <Text style={[s.meta, { color: t.textMuted }]}>User ID: {report.target_user_id}</Text>
              ) : null}

              <Text style={[s.label, { color: t.textMuted, marginTop: 16 }]}>REASON</Text>
              <Text style={[s.value, { color: t.text }]}>
                {String(report.reason || 'other').replaceAll('_', ' ')}
              </Text>
              {report.details ? (
                <Text style={[s.bodyText, { color: t.text }]}>{report.details}</Text>
              ) : null}
              {report.resolution ? (
                <>
                  <Text style={[s.label, { color: t.textMuted, marginTop: 16 }]}>RESOLUTION NOTE</Text>
                  <Text style={[s.bodyText, { color: t.text }]}>{report.resolution}</Text>
                </>
              ) : null}
            </View>

            <View style={[s.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={[s.label, { color: t.textMuted }]}>CONTENT PREVIEW</Text>
              {preview?.media_url && !preview.deleted ? (
                <Image
                  source={{ uri: preview.media_url }}
                  style={s.preview}
                  resizeMode="cover"
                  accessibilityLabel="Reported content preview"
                />
              ) : null}
              <Text style={[s.bodyText, { color: t.text }]}>
                {preview?.deleted
                  ? 'This content was removed.'
                  : preview?.text || 'No content preview is available.'}
              </Text>
              <Text style={[s.meta, { color: t.textMuted }]}>
                Type: {report.content_type || 'unknown'}
                {report.content_id ? ` · ID: ${report.content_id}` : ''}
              </Text>
            </View>

            {error ? <Text style={{ color: t.danger, marginBottom: 12 }}>{error}</Text> : null}

            <Text style={[s.section, { color: t.text }]}>Report actions</Text>
            <View style={s.actions}>
              <ActionButton
                label="Start review"
                disabled={busy !== '' || isAi || status !== 'open'}
                onPress={() => void patchStatus('reviewing', 'Review started by moderator')}
                color={t.accent}
              />
              <ActionButton
                label="Resolve"
                disabled={busy !== '' || !['open', 'reviewing'].includes(status)}
                onPress={() => void patchStatus('resolved', 'Resolved by moderator')}
                color="#16834A"
              />
              <ActionButton
                label="Dismiss"
                disabled={busy !== '' || !['open', 'reviewing'].includes(status)}
                onPress={() => void patchStatus('dismissed', 'Dismissed by moderator')}
                color={t.textMuted}
              />
              {canRemove ? (
                <ActionButton
                  label="Remove content"
                  disabled={busy !== ''}
                  onPress={() => setRemoving(true)}
                  color={t.danger}
                />
              ) : null}
            </View>

            <Text style={[s.section, { color: t.text }]}>Account actions</Text>
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder="Reason for account action (required)"
              placeholderTextColor={t.textMuted}
              style={[s.input, { color: t.text, borderColor: t.border, backgroundColor: t.surface }]}
            />
            <View style={s.actions}>
              <ActionButton
                label="Warn"
                disabled={busy !== '' || !report.target_user_id}
                onPress={() => void enforce('warning')}
                color={t.accent}
              />
              <ActionButton
                label="Suspend"
                disabled={busy !== '' || !report.target_user_id}
                onPress={() => void enforce('suspend')}
                color="#B26A00"
              />
              <ActionButton
                label="Ban"
                disabled={busy !== '' || !report.target_user_id}
                onPress={() => void enforce('ban')}
                color={t.danger}
              />
            </View>

            <Text style={[s.meta, { color: t.textMuted, marginTop: 14 }]}>
              Changes save on the server and update the report counts.
            </Text>
          </>
        )}
      </ScrollView>

      {removing && report ? (
        <ModerationDeleteDialog
          visible
          kind={kindFor(report.content_type)}
          username={report.target_username || 'account'}
          onClose={() => setRemoving(false)}
          onDelete={removeContent}
        />
      ) : null}
    </SafeAreaView>
  );
}

function ActionButton({
  label,
  onPress,
  disabled,
  color,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[s.action, { backgroundColor: color, opacity: disabled ? 0.4 : 1 }]}>
      <Text style={s.actionText}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 16, paddingBottom: 48 },
  title: { fontSize: 26, fontWeight: '900', marginTop: 14, marginBottom: 15 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  value: { fontSize: 15, fontWeight: '800', marginTop: 4 },
  meta: { fontSize: 12, marginTop: 4 },
  bodyText: { fontSize: 13, lineHeight: 19, marginTop: 8 },
  preview: { width: '100%', height: 190, borderRadius: 10, marginTop: 10, backgroundColor: '#00000010' },
  section: { fontSize: 17, fontWeight: '800', marginTop: 12, marginBottom: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  action: { paddingHorizontal: 13, paddingVertical: 11, borderRadius: 9, minHeight: 44, justifyContent: 'center' },
  actionText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, minHeight: 46, marginBottom: 10 },
});
