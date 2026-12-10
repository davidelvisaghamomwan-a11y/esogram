import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { inviteLiveGuest } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { useLayout, TOUCH_TARGET } from '@/lib/layout';

export default function LiveInviteGuest() {
  const { liveId, guest } = useLocalSearchParams<{ liveId: string; guest?: string }>();
  const theme = useTheme();
  const layout = useLayout();
  const [userId, setUserId] = useState(guest ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const invite = async () => {
    if (!liveId || !userId.trim() || busy) return;
    setBusy(true); setMessage('');
    try { await inviteLiveGuest(liveId, userId.trim()); setMessage('Invitation sent.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not send invitation.'); }
    finally { setBusy(false); }
  };
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => router.back()} style={styles.back}><Text style={{ color: theme.text, fontSize: 24 }}>‹</Text></Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Invite a guest</Text>
        <View style={styles.back} />
      </View>
      <View style={{ padding: layout.gutter, gap: 14 }}>
        <Text style={{ color: theme.textMuted, fontSize: 13, lineHeight: 19 }}>Enter the account ID of a follower. The invitation is stored on the server and can be accepted by that account.</Text>
        <TextInput value={userId} onChangeText={setUserId} placeholder="Follower account ID" placeholderTextColor={theme.textMuted} autoCapitalize="none" style={[styles.input, { color: theme.text, backgroundColor: theme.input, borderColor: theme.border }]} />
        <Pressable disabled={busy || !userId.trim()} onPress={invite} style={[styles.button, { backgroundColor: theme.accent, opacity: busy || !userId.trim() ? 0.5 : 1 }]}>{busy ? <ActivityIndicator color={theme.onAccent} /> : <Text style={{ color: theme.onAccent, fontWeight: '800' }}>Send invitation</Text>}</Pressable>
        <Pressable onPress={() => router.push(`/live/${liveId}/invite/pending`)} style={[styles.button, { backgroundColor: theme.surface }]}><Text style={{ color: theme.text, fontWeight: '700' }}>Pending invitations</Text></Pressable>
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
  input: { minHeight: 50, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14 },
  button: { minHeight: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', padding: 12 },
});
