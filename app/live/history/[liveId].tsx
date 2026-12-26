import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchLiveHistory, type LiveHistoryEntry } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';

export default function LiveHistoryDetail() {
  const { liveId } = useLocalSearchParams<{ liveId: string }>();
  const theme = useTheme();
  const layout = useLayout();
  const [entry, setEntry] = useState<LiveHistoryEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetchLiveHistory()
      .then((items) => { if (active) setEntry(items.find((item) => item.live_id === liveId) ?? null); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load live insights.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [liveId]);
  const metrics = entry ? [
    ['Duration', `${Math.floor(entry.duration_seconds / 60)}m ${entry.duration_seconds % 60}s`],
    ['Total viewers', String(entry.viewers_count)],
    ['Peak viewers', String(entry.peak_viewers)],
    ['Comments', String(entry.comments_count)],
    ['Gifts', String(entry.gifts_count)],
    ['Coins earned', String(entry.gifts_coins)],
  ] : [];
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={{ color: theme.text, fontSize: 24 }}>‹</Text></Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Live insights</Text><View style={styles.back} />
      </View>
      {loading ? <ActivityIndicator style={{ marginTop: 32 }} /> : entry ? <ScrollView contentContainerStyle={{ padding: layout.gutter, gap: 14 }}>
        <Text style={[styles.heading, { color: theme.text }]}>{entry.title}</Text>
        <Text style={[styles.date, { color: theme.textMuted }]}>{new Date(entry.created_at).toLocaleString()}</Text>
        <View style={styles.grid}>{metrics.map(([label, value]) => <View key={label} style={[styles.metric, { backgroundColor: theme.surface, borderColor: theme.border }]}><Text style={[styles.value, { color: theme.text }]}>{value}</Text><Text style={[styles.label, { color: theme.textMuted }]}>{label}</Text></View>)}</View>
        {!!entry.replay_url && <Pressable onPress={() => router.push(`/live/${liveId}/replay`)} style={[styles.button, { backgroundColor: theme.accent }]}><Text style={{ color: theme.onAccent, fontWeight: '800' }}>Watch replay</Text></Pressable>}
      </ScrollView> : <View style={styles.empty}><Text style={{ color: theme.textMuted }}>{error || 'Live insights were not found.'}</Text></View>}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: TOUCH_TARGET, height: TOUCH_TARGET, justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800' },
  heading: { fontSize: 19, fontWeight: '900' },
  date: { fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metric: { width: '48%', minHeight: 92, borderWidth: 1, borderRadius: 14, padding: 14, justifyContent: 'center', gap: 5 },
  value: { fontSize: 22, fontWeight: '900' },
  label: { fontSize: 12 },
  button: { minHeight: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
