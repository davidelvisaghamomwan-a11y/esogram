import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { ModeratorBackground } from '@/components/ModeratorBackground';
import { ModeratorHeader } from '@/components/ModeratorHeader';
import { useTheme } from '@/lib/theme';

type VerificationRequest = {
  id: string;
  user_id: string;
  username: string;
  display_name?: string | null;
  email?: string | null;
  full_name: string;
  known_as?: string | null;
  category?: string | null;
  audience?: string | null;
  links?: string | null;
  created_at: string;
  subscription_status?: string | null;
  subscription_plan?: string | null;
};

export default function VerifiedRequestsScreen() {
  const theme = useTheme();
  const [requests, setRequests] = useState<VerificationRequest[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [giftUsername, setGiftUsername] = useState('');
  const [giftNotice, setGiftNotice] = useState('');
  const [giftBusy, setGiftBusy] = useState(false);

  const giftTick = async (verified: boolean) => {
    const clean = giftUsername.trim().replace(/^@+/, '');
    if (!clean) { setError('Enter a username first.'); return; }
    setGiftBusy(true);
    setError('');
    setGiftNotice('');
    try {
      const res = await apiRequest<{ username: string; is_verified: boolean }>('/api/admin/verified/grant', {
        method: 'POST',
        body: JSON.stringify({ username: clean, verified }),
      });
      setGiftNotice(`@${res.username} is now ${res.is_verified ? 'verified' : 'not verified'}.`);
      setGiftUsername('');
    } catch (cause: any) {
      setError(cause?.message || 'Could not update verification');
    } finally {
      setGiftBusy(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiRequest<{ requests: VerificationRequest[] }>('/api/moderation/verified');
      setRequests(result.requests ?? []);
    } catch (cause: any) {
      setError(cause?.message || 'Could not load verification requests');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const decide = async (item: VerificationRequest, status: 'approved' | 'rejected') => {
    const note = (notes[item.id] ?? '').trim();
    if (note.length < 5) {
      setError('Add a review note of at least five characters before deciding.');
      return;
    }
    setBusy(item.id);
    setError('');
    try {
      await apiRequest('/api/moderation/verified/' + encodeURIComponent(item.id), {
        method: 'PATCH',
        body: JSON.stringify({ status, note }),
      });
      setRequests((current) => current.filter((request) => request.id !== item.id));
    } catch (cause: any) {
      setError(cause?.message || 'The verification decision failed');
    } finally {
      setBusy('');
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ModeratorBackground />
      <ScrollView contentContainerStyle={styles.body}>
        <ModeratorHeader title="Verified requests" />
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>
          Review applications. An approved account receives its public blue tick only while its verification subscription is active.
        </Text>
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.name, { color: theme.text }]}>Gift blue tick</Text>
          <TextInput
            value={giftUsername}
            onChangeText={setGiftUsername}
            autoCapitalize="none"
            placeholder="@username"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          />
          <View style={styles.actions}>
            <Pressable disabled={giftBusy} onPress={() => void giftTick(true)} style={[styles.action, styles.approve]}>
              <Text style={styles.actionText}>{giftBusy ? 'Saving…' : 'Grant tick'}</Text>
            </Pressable>
            <Pressable disabled={giftBusy} onPress={() => void giftTick(false)} style={[styles.action, { backgroundColor: theme.danger }]}>
              <Text style={styles.actionText}>Remove tick</Text>
            </Pressable>
          </View>
          {Boolean(giftNotice) && <Text style={{ color: theme.accent, marginTop: 8 }}>{giftNotice}</Text>}
        </View>
        <Pressable onPress={load} style={styles.refresh}>
          <Text style={{ color: theme.accent, fontWeight: '800' }}>Refresh</Text>
        </Pressable>
        {Boolean(error) && <Text style={{ color: theme.danger, marginBottom: 12 }}>{error}</Text>}
        {loading ? <ActivityIndicator color={theme.accent} style={{ margin: 24 }} /> :
          requests.length === 0 ? <Text style={{ color: theme.textMuted, marginTop: 18 }}>There are no pending verification requests.</Text> :
          requests.map((item) => (
            <View key={item.id} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.name, { color: theme.text }]}>{item.full_name}</Text>
              <Text style={[styles.meta, { color: theme.textMuted }]}>@{item.username} · {item.email || 'No email'}</Text>
              {item.known_as ? <Text style={[styles.meta, { color: theme.textMuted }]}>Known as: {item.known_as}</Text> : null}
              {item.category ? <Text style={[styles.meta, { color: theme.textMuted }]}>Category: {item.category}</Text> : null}
              {item.audience ? <Text style={[styles.meta, { color: theme.textMuted }]}>Audience: {item.audience}</Text> : null}
              <Text style={[styles.meta, { color: theme.textMuted }]}>Subscription: {item.subscription_status || 'not active'}{item.subscription_plan ? ' · ' + item.subscription_plan : ''}</Text>
              {item.links ? <Text style={[styles.meta, { color: theme.textMuted }]}>Links: {item.links}</Text> : null}
              <Text style={[styles.meta, { color: theme.textMuted }]}>Submitted: {new Date(item.created_at).toLocaleString()}</Text>
              <TextInput
                value={notes[item.id] ?? ''}
                onChangeText={(value) => setNotes((current) => ({ ...current, [item.id]: value }))}
                placeholder="Review note (required)"
                placeholderTextColor={theme.textMuted}
                multiline
                style={[styles.input, { color: theme.text, borderColor: theme.border }]}
              />
              <View style={styles.actions}>
                <Pressable disabled={busy === item.id} onPress={() => decide(item, 'approved')} style={[styles.action, styles.approve]}>
                  <Text style={styles.actionText}>{busy === item.id ? 'Saving…' : 'Approve'}</Text>
                </Pressable>
                <Pressable disabled={busy === item.id} onPress={() => decide(item, 'rejected')} style={[styles.action, { backgroundColor: theme.danger }]}>
                  <Text style={styles.actionText}>Reject</Text>
                </Pressable>
              </View>
            </View>
          ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 26, fontWeight: '900' },
  subtitle: { fontSize: 13, lineHeight: 19, marginTop: 7, marginBottom: 12 },
  refresh: { alignSelf: 'flex-end', padding: 9 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  name: { fontSize: 16, fontWeight: '900' },
  meta: { fontSize: 12, lineHeight: 17, marginTop: 5 },
  input: { borderWidth: 1, borderRadius: 10, padding: 11, minHeight: 70, marginTop: 13, textAlignVertical: 'top' },
  actions: { flexDirection: 'row', gap: 9, marginTop: 12 },
  action: { flex: 1, minHeight: 42, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  approve: { backgroundColor: '#16834A' },
  actionText: { color: '#fff', fontSize: 12, fontWeight: '900' },
});
