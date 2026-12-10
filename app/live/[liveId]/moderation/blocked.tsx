import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchLiveBlockedUsers, moderateLiveUser } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';

type BlockedUser = { user_id: string; username: string; avatar_url: string | null; created_at: string };
export default function BlockedLiveUsers() {
  const { liveId } = useLocalSearchParams<{ liveId: string }>();
  const theme = useTheme();
  const layout = useLayout();
  const [items, setItems] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => { if (!liveId) return; try { setItems(await fetchLiveBlockedUsers(liveId)); } finally { setLoading(false); } }, [liveId]);
  useEffect(() => { load(); }, [load]);
  const unblock = async (userId: string) => { await moderateLiveUser(liveId, 'unblock', userId); await load(); };
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={{ color: theme.text, fontSize: 24 }}>‹</Text></Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Blocked viewers</Text><View style={styles.back} />
      </View>
      {loading ? <ActivityIndicator style={{ marginTop: 32 }} /> : <ScrollView contentContainerStyle={{ padding: layout.gutter, gap: 10 }}>
        {items.map((item) => <View key={item.user_id} style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={{ flex: 1, color: theme.text, fontWeight: '800' }}>{item.username}</Text>
          <Pressable onPress={() => unblock(item.user_id)} style={[styles.unblock, { borderColor: theme.border }]}><Text style={{ color: theme.text, fontWeight: '700' }}>Unblock</Text></Pressable>
        </View>)}
        {!items.length && <Text style={{ color: theme.textMuted, textAlign: 'center', padding: 24 }}>No blocked viewers.</Text>}
      </ScrollView>}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: TOUCH_TARGET, height: TOUCH_TARGET, justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800' },
  row: { minHeight: 64, borderWidth: 1, borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center' },
  unblock: { minHeight: 40, borderWidth: 1, borderRadius: 10, justifyContent: 'center', paddingHorizontal: 12 },
});
