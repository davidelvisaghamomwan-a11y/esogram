import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { moderateLiveUser, fetchLiveModerationLog, type LiveModerationLogEntry } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';

const ACTIONS = [
  ['make_moderator', 'Make moderator'],
  ['mute', 'Mute user'],
  ['unmute', 'Unmute user'],
  ['block', 'Block from this Live'],
  ['unblock', 'Unblock user'],
] as const;

export default function LiveModeration() {
  const { liveId } = useLocalSearchParams<{ liveId: string }>();
  const theme = useTheme();
  const layout = useLayout();
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [log, setLog] = useState<LiveModerationLogEntry[]>([]);
  useEffect(() => { if (liveId) fetchLiveModerationLog(liveId).then(setLog).catch(() => {}); }, [liveId]);
  const perform = async (action: typeof ACTIONS[number][0]) => {
    if (!liveId || !target.trim() || busy) return;
    const run = async () => {
      setBusy(true); setMessage('');
      try { await moderateLiveUser(liveId, action, target.trim()); setMessage('Moderation updated.'); }
      catch (error) { setMessage(error instanceof Error ? error.message : 'Action failed.'); }
      finally { setBusy(false); }
    };
    if (action === 'block') Alert.alert('Block this viewer?', 'They will be removed and cannot rejoin this Live.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Block', style: 'destructive', onPress: run }]);
    else await run();
  };
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={{ color: theme.text, fontSize: 24 }}>‹</Text></Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Live moderation</Text>
        <View style={styles.back} />
      </View>
      <View style={{ padding: layout.gutter, gap: 14 }}>
        <Text style={[styles.description, { color: theme.textMuted }]}>Only the host and assigned moderators can use these controls. Enter the viewer&apos;s account ID.</Text>
        <TextInput value={target} onChangeText={setTarget} placeholder="Viewer account ID" placeholderTextColor={theme.textMuted} autoCapitalize="none" style={[styles.input, { color: theme.text, backgroundColor: theme.input, borderColor: theme.border }]} />
        {ACTIONS.map(([action, label]) => (
          <Pressable key={action} disabled={busy || !target.trim()} onPress={() => perform(action)} style={[styles.action, { backgroundColor: action === 'block' ? theme.danger : theme.surface, opacity: busy || !target.trim() ? 0.5 : 1 }]}>
            <Text style={[styles.actionText, { color: action === 'block' ? '#FFFFFF' : theme.text }]}>{label}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => router.push(`/live/${liveId}/moderation/blocked`)} style={[styles.action, { backgroundColor: theme.surface }]}><Text style={[styles.actionText, { color: theme.text }]}>View blocked viewers</Text></Pressable>
        <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', marginTop: 10 }}>Recent actions</Text>
        {log.slice(0, 20).map((item) => <View key={item.id} style={[styles.logRow, { borderColor: theme.border }]}>
          <Text style={{ color: theme.text, fontSize: 12, flex: 1 }}>{item.moderator_username} {item.action.replaceAll('_', ' ')} {item.target_username ? `@${item.target_username}` : ''}</Text>
          <Text style={{ color: theme.textMuted, fontSize: 10 }}>{new Date(item.created_at).toLocaleTimeString()}</Text>
        </View>)}
        {!log.length && <Text style={{ color: theme.textMuted, fontSize: 12 }}>No moderation actions yet.</Text>}
        {busy && <ActivityIndicator />}
        {!!message && <Text accessibilityLiveRegion="polite" style={{ color: theme.text }}>{message}</Text>}
      </View>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: TOUCH_TARGET, height: TOUCH_TARGET, justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800' },
  description: { fontSize: 13, lineHeight: 19 },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14 },
  action: { minHeight: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  actionText: { fontSize: 14, fontWeight: '700' },
  logRow: { minHeight: 42, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
