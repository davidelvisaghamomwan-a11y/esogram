import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { deleteLiveHistory, fetchLiveHistory, saveLiveReplay, type LiveHistoryEntry } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';
import { showDeleteError } from '@/utils/deleteError';

export default function LiveHistoryScreen() {
  const theme = useTheme();
  const layout = useLayout();
  const [items, setItems] = useState<LiveHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [replayBusy, setReplayBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<'my' | 'watched' | 'saved'>('my');
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setItems(await fetchLiveHistory());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load live history. Try again.');
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const openReplay = async (item: LiveHistoryEntry) => {
    if (replayBusy) return;
    if (item.replay_url) {
      router.push(`/live/${item.live_id}/replay`);
      return;
    }
    setReplayBusy(item.live_id);
    try {
      const replay = await saveLiveReplay(item.live_id);
      setItems((current) => current.map((row) => row.live_id === item.live_id ? { ...row, replay_url: replay.video_url } : row));
      router.push(`/live/${item.live_id}/replay`);
    } catch (reason) {
      Alert.alert('Replay unavailable', reason instanceof Error ? reason.message : 'The replay is not ready yet. Try again shortly.');
    } finally {
      setReplayBusy(null);
    }
  };
  const remove = async (id: string) => {
    const index = items.findIndex((item) => item.live_id === id);
    const removed = items[index];
    if (!removed) return;
    setItems((current) => current.filter((item) => item.live_id !== id));
    try {
      await deleteLiveHistory(id);
    } catch {
      setItems((current) => {
        if (current.some((item) => item.live_id === id)) return current;
        const restored = [...current];
        restored.splice(Math.min(index, restored.length), 0, removed);
        return restored;
      });
      showDeleteError('live');
    }
  };
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={{ color: theme.text, fontSize: 24 }}>‹</Text></Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Live history</Text>
        <Pressable onPress={() => router.push('/live')} style={styles.back}><Text style={{ color: theme.accent, fontWeight: '800' }}>Live</Text></Pressable>
      </View>
      <View style={[styles.tabs, { borderColor: theme.border }]}>
        {([['my', 'My Lives'], ['watched', 'Watched'], ['saved', 'Saved Replays']] as const).map(([key, label]) => (
          <Pressable key={key} onPress={() => setTab(key)} style={[styles.tab, tab === key && { borderBottomColor: theme.accent, borderBottomWidth: 2 }]}><Text style={{ color: tab === key ? theme.accent : theme.textMuted, fontWeight: '700', fontSize: 12 }}>{label}</Text></Pressable>
        ))}
      </View>
      {loading ? <ActivityIndicator style={{ marginTop: 32 }} /> : error ? (
        <View style={styles.empty}>
          <Text style={{ color: theme.textMuted, textAlign: 'center' }}>{error}</Text>
          <Pressable onPress={() => void load()}><Text style={{ color: theme.accent, fontWeight: '800' }}>Try again</Text></Pressable>
        </View>
      ) : tab !== 'my' ? (
        <View style={styles.empty}><Text style={{ color: theme.textMuted }}>This history view is not available yet.</Text></View>
      ) : <ScrollView contentContainerStyle={{ padding: layout.gutter, gap: 10 }}>
        {items.map((item) => <View key={item.id} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.thumb}><Text style={styles.thumbText}>LIVE</Text></View>
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={2}>{item.title}</Text>
            <Text style={[styles.meta, { color: theme.textMuted }]}>{new Date(item.created_at).toLocaleDateString()} · {Math.floor(item.duration_seconds / 60)} min</Text>
            <Text style={[styles.meta, { color: theme.textMuted }]}>{item.viewers_count} viewers · {item.peak_viewers} peak</Text>
            <Text style={[styles.meta, { color: theme.textMuted }]}>{item.comments_count} comments · {item.gifts_count} gifts · {item.gifts_coins} coins</Text>
            <View style={styles.actions}>
              <Pressable disabled={replayBusy === item.live_id} onPress={() => void openReplay(item)}><Text style={{ color: theme.accent, fontWeight: '800' }}>{replayBusy === item.live_id ? 'Checking replay…' : item.replay_url ? 'Watch replay' : 'Check replay'}</Text></Pressable>
              <Pressable onPress={() => router.push(`/live/history/${item.live_id}`)}><Text style={{ color: theme.accent, fontWeight: '800' }}>Insights</Text></Pressable>
              <Pressable onPress={() => remove(item.live_id)}><Text style={{ color: theme.danger, fontWeight: '800' }}>Delete</Text></Pressable>
            </View>
          </View>
        </View>)}
        {!items.length && <View style={styles.empty}><Text style={{ color: theme.textMuted }}>No lives yet.</Text><Pressable onPress={() => router.push('/live')}><Text style={{ color: theme.accent, fontWeight: '800' }}>Go Live</Text></Pressable></View>}
      </ScrollView>}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  back: { minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET, justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800' },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, flexDirection: 'row', gap: 12 },
  thumb: { width: 96, aspectRatio: 1.25, borderRadius: 10, backgroundColor: '#262626', alignItems: 'center', justifyContent: 'center' },
  thumbText: { color: '#FF3040', fontSize: 11, fontWeight: '900' },
  cardTitle: { fontSize: 14, fontWeight: '800' },
  meta: { fontSize: 11 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 4 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
});
