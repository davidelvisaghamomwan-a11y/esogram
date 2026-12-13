import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiRequest, saveLiveReplay, type LiveHistoryEntry } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { useAdStore } from '@/store/adStore';
import { goBack } from '@/utils/navigation';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';

export default function LiveSummaryScreen() {
  const { liveId } = useLocalSearchParams<{ liveId: string }>();
  const theme = useTheme();
  const layout = useLayout();
  const [entry, setEntry] = useState<LiveHistoryEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [loadError, setLoadError] = useState(false);
  const load = useCallback(async (active: () => boolean = () => true) => {
    setLoading(true);
    setLoadError(false);
    try {
      const result = await apiRequest<{ summary: LiveHistoryEntry }>(`/api/live/${encodeURIComponent(liveId)}/summary`);
      if (active()) setEntry(result.summary);
    } catch {
      if (active()) { setEntry(null); setLoadError(true); }
    } finally {
      if (active()) setLoading(false);
    }
  }, [liveId]);
  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => { active = false; };
  }, [load]);
  // Interstitial after the broadcast ends, not during it.
  useEffect(() => {
    useAdStore.getState().showInterstitial('live_end');
  }, []);
  const saveReplay = async () => {
    setSaving(true); setMessage('');
    try { await saveLiveReplay(liveId); setMessage('Replay saved and added to your history.'); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Replay is still processing. Try again shortly.'); }
    finally { setSaving(false); }
  };
  const metrics = entry ? [
    ['Duration', `${Math.floor(entry.duration_seconds / 60)}m ${entry.duration_seconds % 60}s`],
    ['Total viewers', String(entry.viewers_count)],
    ['Peak viewers', String(entry.peak_viewers)],
    ['Comments', String(entry.comments_count)],
    ['Gifts', String(entry.gifts_count)],
    ['Coins', String(entry.gifts_coins)],
  ] : [];
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => goBack('/live')} style={styles.back}><Text style={{ color: theme.text, fontSize: 24 }}>‹</Text></Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Live ended</Text><View style={styles.back} />
      </View>
      {loading ? <ActivityIndicator style={{ marginTop: 32 }} /> : <ScrollView contentContainerStyle={{ padding: layout.gutter, gap: 16 }}>
        <Text style={[styles.heading, { color: theme.text }]}>{entry?.title ?? 'Your Live broadcast'}</Text>
        <Text style={[styles.subheading, { color: theme.textMuted }]}>{loadError ? 'Live insights are unavailable right now.' : 'Insights recorded during your broadcast.'}</Text>
        <View style={styles.grid}>{metrics.map(([label, value]) => <View key={label} style={[styles.metric, { backgroundColor: theme.surface, borderColor: theme.border }]}><Text style={[styles.value, { color: theme.text }]}>{value}</Text><Text style={[styles.label, { color: theme.textMuted }]}>{label}</Text></View>)}</View>
        {loadError && <Pressable onPress={() => void load()} style={[styles.button, { backgroundColor: theme.surface }]} accessibilityRole="button"><Text style={{ color: theme.text }}>Retry insights</Text></Pressable>}
        {entry?.replay_url ? (
          <Pressable onPress={() => router.push(`/live/${liveId}/replay`)} style={[styles.button, { backgroundColor: theme.accent }]}><Text style={{ color: theme.onAccent, fontWeight: '800' }}>Watch replay</Text></Pressable>
        ) : entry ? (
          <Pressable disabled={saving} onPress={saveReplay} style={[styles.button, { backgroundColor: theme.accent, opacity: saving ? 0.6 : 1 }]}><Text style={{ color: theme.onAccent, fontWeight: '800' }}>{saving ? 'Checking recording…' : 'Save replay'}</Text></Pressable>
        ) : null}
        {!!message && <Text accessibilityLiveRegion="polite" style={{ color: theme.textMuted }}>{message}</Text>}
        <Pressable onPress={() => router.replace('/live/history')} style={[styles.button, { backgroundColor: theme.surface }]}><Text style={{ color: theme.text, fontWeight: '800' }}>Done · Live history</Text></Pressable>
      </ScrollView>}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: TOUCH_TARGET, height: TOUCH_TARGET, justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800' },
  heading: { fontSize: 22, fontWeight: '900' },
  subheading: { fontSize: 13, lineHeight: 19 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metric: { width: '48%', minHeight: 92, borderWidth: 1, borderRadius: 14, padding: 14, justifyContent: 'center', gap: 5 },
  value: { fontSize: 22, fontWeight: '900' },
  label: { fontSize: 12 },
  button: { minHeight: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
});
