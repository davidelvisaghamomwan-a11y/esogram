import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchLiveInvites, respondToLiveGuestInvite, type LiveGuestInvite } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';

export default function PendingLiveInvites() {
  const { liveId } = useLocalSearchParams<{ liveId: string }>();
  const theme = useTheme();
  const layout = useLayout();
  const [items, setItems] = useState<LiveGuestInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => { if (!liveId) return; try { setItems(await fetchLiveInvites(liveId)); } finally { setLoading(false); } }, [liveId]);
  useEffect(() => { load(); const timer = setInterval(load, 8000); return () => clearInterval(timer); }, [load]);
  const cancel = async (invite: LiveGuestInvite) => {
    setBusy(invite.id);
    try { await respondToLiveGuestInvite(liveId, invite.id, 'cancel'); await load(); }
    finally { setBusy(null); }
  };
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={{ color: theme.text, fontSize: 24 }}>‹</Text></Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Guest invitations</Text><View style={styles.back} />
      </View>
      {loading ? <ActivityIndicator style={{ marginTop: 32 }} /> : <ScrollView contentContainerStyle={{ padding: layout.gutter, gap: 10 }}>
        {items.map((item) => <View key={item.id} style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={{ flex: 1, gap: 4 }}><Text style={{ color: theme.text, fontWeight: '800' }}>{item.username ?? item.guest_id}</Text><Text style={{ color: theme.textMuted, fontSize: 12 }}>{item.status}</Text></View>
          {item.status === 'pending' && (item.can_respond ? (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Pressable disabled={busy === item.id} onPress={async () => { setBusy(item.id); try { await respondToLiveGuestInvite(liveId, item.id, 'accept'); await load(); } finally { setBusy(null); } }} style={[styles.cancel, { backgroundColor: theme.accent }]}><Text style={{ color: theme.onAccent, fontWeight: '700' }}>Accept</Text></Pressable>
              <Pressable disabled={busy === item.id} onPress={async () => { setBusy(item.id); try { await respondToLiveGuestInvite(liveId, item.id, 'decline'); await load(); } finally { setBusy(null); } }} style={[styles.cancel, { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }]}><Text style={{ color: theme.text, fontWeight: '700' }}>Decline</Text></Pressable>
            </View>
          ) : <Pressable disabled={busy === item.id} onPress={() => cancel(item)} style={[styles.cancel, { backgroundColor: theme.danger }]}><Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{busy === item.id ? '…' : 'Cancel'}</Text></Pressable>)}
        </View>)}
        {!items.length && <Text style={{ color: theme.textMuted, textAlign: 'center', padding: 24 }}>No invitations yet.</Text>}
      </ScrollView>}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: TOUCH_TARGET, height: TOUCH_TARGET, justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800' },
  row: { minHeight: 70, borderWidth: 1, borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  cancel: { minHeight: 40, minWidth: 72, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
});
