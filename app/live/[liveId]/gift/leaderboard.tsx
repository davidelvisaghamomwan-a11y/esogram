import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchLiveGiftLeaderboard, type LiveGiftLeaderboardEntry } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';

export default function LiveGiftLeaderboard() {
  const { liveId } = useLocalSearchParams<{ liveId: string }>();
  const theme = useTheme();
  const layout = useLayout();
  const [items, setItems] = useState<LiveGiftLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!liveId) return;
    try { setItems(await fetchLiveGiftLeaderboard(liveId)); } finally { setLoading(false); }
  }, [liveId]);
  useEffect(() => { load(); const timer = setInterval(load, 8000); return () => clearInterval(timer); }, [load]);
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={{ color: theme.text, fontSize: 24 }}>‹</Text></Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Top gifters</Text>
        <View style={styles.back} />
      </View>
      {loading ? <ActivityIndicator style={{ marginTop: 32 }} /> : (
        <ScrollView contentContainerStyle={{ padding: layout.gutter, gap: 10 }}>
          {items.map((item, index) => (
            <View key={item.user_id} style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.rank, { color: index < 3 ? '#D69A00' : theme.textMuted }]}>{index === 0 ? '👑' : index + 1}</Text>
              <View style={styles.user}>
                <Text style={[styles.name, { color: theme.text }]}>{item.username}</Text>
                <Text style={[styles.meta, { color: theme.textMuted }]}>{item.gifts_count} gifts · {item.coins_sent} coins</Text>
              </View>
            </View>
          ))}
          {!items.length && <Text style={{ color: theme.textMuted, textAlign: 'center', padding: 24 }}>No gifts have been sent yet.</Text>}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: TOUCH_TARGET, height: TOUCH_TARGET, justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800' },
  row: { minHeight: 72, borderWidth: 1, borderRadius: 14, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 14 },
  rank: { width: 32, fontSize: 18, fontWeight: '900', textAlign: 'center' },
  user: { flex: 1, gap: 4 },
  name: { fontSize: 14, fontWeight: '800' },
  meta: { fontSize: 12 },
});
