import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { API_BASE_URL } from '@/lib/config';
import { loadSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

type AiItem = {
  id: string;
  user_id: string;
  username: string;
  email?: string;
  content_type: string;
  content_id: string;
  media_type: string;
  status: string;
  category: string;
  score: number;
  created_at: string;
  appeal_reason?: string | null;
  appeal_status?: string | null;
  evidence_json?: string | null;
};

export default function AiModerationScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [items, setItems] = useState<AiItem[]>([]);
  const [active, setActive] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [queue, status, session] = await Promise.all([
        apiRequest<{ items: AiItem[] }>('/api/moderation/ai'),
        apiRequest<{ active: boolean; configured: boolean }>('/api/moderation/ai/status'),
        loadSession(),
      ]);
      setItems(queue.items || []);
      setActive(Boolean(status.active));
      setConfigured(Boolean(status.configured));
      setToken(session || null);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load AI moderation.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    refresh().catch(() => {});
  }, [refresh]));

  const decide = async (item: AiItem, action: 'approve' | 'reject') => {
    setBusyId(item.id);
    try {
      await apiRequest('/api/moderation/ai/' + encodeURIComponent(item.id), {
        method: 'PATCH',
        body: JSON.stringify({ action, note: action === 'approve' ? 'Approved after moderator review.' : 'Rejected after moderator review.' }),
      });
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Review action failed.');
    } finally {
      setBusyId('');
    }
  };

  // The same delete the Reports inbox uses: the post leaves for everyone, and
  // the queue item goes with it.
  const removeContent = async (item: AiItem) => {
    setBusyId(item.id);
    try {
      await apiRequest('/api/posts/' + encodeURIComponent(item.content_id), { method: 'DELETE' });
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete post.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <SafeAreaView style={[s.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={s.content}>
        <Pressable onPress={() => router.back()}><Text style={{ color: theme.accent, fontWeight: '800' }}>‹ Back to Moderator Center</Text></Pressable>
        <Text style={[s.title, { color: theme.text }]}>AI content moderation</Text>
        <Text style={[s.subtitle, { color: theme.textMuted }]}>Images and video post covers are scanned before publication when scanning is active. Uploaded videos are not scanned. Review uncertain detections and high-confidence blocks here.</Text>
        <View style={[s.status, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[s.statusTitle, { color: theme.text }]}>{active ? 'AI scanning is active' : 'AI scanning is not active'}</Text>
          <Text style={[s.statusText, { color: theme.textMuted }]}>{configured ? 'Sightengine credentials are configured.' : 'Sightengine API credentials are missing.'}</Text>
          {!active ? <Text style={[s.statusText, { color: theme.danger }]}>Set SIGHTENGINE_API_USER, SIGHTENGINE_API_SECRET and AI_MODERATION_ENABLED=true on the Worker.</Text> : null}
        </View>
        {error ? <Text style={{ color: theme.danger, marginVertical: 12 }}>{error}</Text> : null}
        <View style={s.sectionRow}>
          <Text style={[s.section, { color: theme.text }]}>Items requiring review</Text>
          <Pressable onPress={refresh}><Text style={{ color: theme.accent, fontWeight: '800' }}>Refresh</Text></Pressable>
        </View>
        {loading ? <ActivityIndicator color={theme.accent} style={{ margin: 24 }} /> : items.length === 0 ? (
          <View style={[s.empty, { borderColor: theme.border }]}><Text style={[s.emptyTitle, { color: theme.text }]}>No pending detections</Text><Text style={{ color: theme.textMuted }}>New AI flags will appear here.</Text></View>
        ) : items.map((item) => {
          const previewUrl = API_BASE_URL + '/api/moderation/ai/' + encodeURIComponent(item.id) + '/media';
          return (
            <View key={item.id} style={[s.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {item.media_type === 'live' ? (
                <View style={[s.preview, s.livePreview, { backgroundColor: theme.background, borderColor: theme.border }]}>
                  <Text style={{ color: theme.text, fontWeight: '800' }}>Live broadcast safety alert</Text>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>Flagged frame · {(() => { try { const evidence = JSON.parse(item.evidence_json || '{}'); return evidence.frame_position_ms != null ? Math.round(Number(evidence.frame_position_ms) / 1000) + 's' : 'timestamp unavailable'; } catch { return 'timestamp unavailable'; } })()}</Text>
                </View>
              ) : item.content_type === 'story' && item.media_type === 'video' ? (
                <View style={[s.preview, s.livePreview, { backgroundColor: theme.background, borderColor: theme.border }]}>
                  <Text style={{ color: theme.text, fontWeight: '800' }}>Story video held for review</Text>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>The original video is access-restricted while this decision is pending.</Text>
                </View>
              ) : (
                <Image source={{ uri: previewUrl, headers: token ? { Authorization: 'Bearer ' + token } : undefined }} style={s.preview} resizeMode="cover" />
              )}
              <View style={s.meta}>
                <Text style={[s.itemTitle, { color: theme.text }]}>@{item.username} · {item.content_type} {item.media_type}</Text>
                <Text style={[s.detail, { color: theme.textMuted }]}>Detection: {String(item.category).replace(/_/g, ' ')} · confidence {Math.round(Number(item.score || 0) * 100)}%</Text>
                <Text style={[s.detail, { color: item.status === 'blocked' ? theme.danger : theme.textMuted }]}>AI decision: {item.status.toUpperCase()}</Text>
                {item.appeal_reason ? <Text style={[s.appeal, { color: theme.text }]}>Appeal: {item.appeal_reason}</Text> : null}
                <Text style={[s.detail, { color: theme.textMuted }]}>{new Date(item.created_at).toLocaleString()}</Text>
              </View>
              <View style={s.actions}>
                <Pressable disabled={busyId === item.id} onPress={() => decide(item, 'approve')} style={[s.action, { backgroundColor: theme.accent }]}>
                  <Text style={s.actionText}>{busyId === item.id ? 'Saving…' : 'Approve'}</Text>
                </Pressable>
                <Pressable disabled={busyId === item.id} onPress={() => decide(item, 'reject')} style={[s.action, { backgroundColor: theme.danger }]}>
                  <Text style={s.actionText}>Reject</Text>
                </Pressable>
                {['post', 'reel'].includes(item.content_type) && item.content_id ? (
                  <Pressable
                    disabled={busyId === item.id}
                    onPress={() =>
                      Alert.alert(
                        'Delete this post?',
                        item.content_type === 'reel'
                          ? 'The reel is removed for everyone.'
                          : 'The post is removed for everyone.',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Delete', style: 'destructive', onPress: () => void removeContent(item) },
                        ]
                      )
                    }
                    style={[s.action, s.deleteAction, { borderColor: theme.danger }]}>
                    <Text style={[s.deleteText, { color: theme.danger }]}>
                      {item.content_type === 'reel' ? 'DELETE REEL' : 'DELETE POST'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 26, fontWeight: '900', marginTop: 16 },
  subtitle: { fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 16 },
  status: { borderWidth: 1, borderRadius: 13, padding: 14, marginBottom: 18, gap: 5 },
  statusTitle: { fontSize: 15, fontWeight: '900' },
  statusText: { fontSize: 12, lineHeight: 17 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  section: { fontSize: 17, fontWeight: '900' },
  empty: { borderWidth: 1, borderRadius: 13, padding: 20, alignItems: 'center', gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '800' },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 12 },
  preview: { width: '100%', height: 190, borderRadius: 9, backgroundColor: '#222' },
  livePreview: { borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  meta: { gap: 5, marginTop: 10 },
  itemTitle: { fontSize: 14, fontWeight: '900' },
  detail: { fontSize: 12, lineHeight: 17 },
  appeal: { fontSize: 12, lineHeight: 17, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 9, marginTop: 12 },
  action: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  actionText: { color: '#FFFFFF', fontWeight: '900' },
  deleteAction: { borderWidth: 1, backgroundColor: 'transparent' },
  deleteText: { fontSize: 11, fontWeight: '900' },
});
