import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { useTheme } from '@/lib/theme';

type SupportReply = { id: string; message: string; created_at: string; sender_role?: 'user' | 'moderator'; moderator_username?: string | null; username?: string | null };
type SupportTicket = {
  id: string;
  user_id: string;
  topic: string;
  message: string;
  status: string;
  created_at: string;
  username?: string | null;
  display_name?: string | null;
  email?: string | null;
  replies: SupportReply[];
};

const FILTERS = ['all', 'open', 'reviewing', 'resolved', 'dismissed'];

export default function ModeratorSupportInbox() {
  const t = useTheme();
  const router = useRouter();
  const [filter, setFilter] = useState('open');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    else setRefreshing(true);
    try {
      const result = await apiRequest<{ tickets: SupportTicket[] }>('/api/moderation/support?status=' + filter);
      setTickets(result.tickets ?? []);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load support requests.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter]);

  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));

  const changeStatus = async (ticket: SupportTicket, status: string) => {
    try {
      await apiRequest('/api/moderation/support/' + encodeURIComponent(ticket.id), {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await load(true);
    } catch (e: any) {
      Alert.alert('Could not update request', e?.message || 'Please try again.');
    }
  };

  const sendReply = async (ticket: SupportTicket) => {
    const clean = reply.trim();
    if (clean.length < 2) {
      Alert.alert('Reply required', 'Write a reply before sending.');
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      await apiRequest('/api/moderation/support/' + encodeURIComponent(ticket.id), {
        method: 'PATCH',
        body: JSON.stringify({ reply: clean, status: ticket.status === 'open' ? 'reviewing' : ticket.status }),
      });
      setReply('');
      setSelectedId(null);
      await load(true);
      Alert.alert('Reply saved', 'The response is now available in the user’s Contact Us support history.');
    } catch (e: any) {
      Alert.alert('Reply not sent', e?.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const dateLabel = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
  };

  return (
    <SafeAreaView style={[s.screen, { backgroundColor: t.background }]}>
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()}><Text style={{ color: t.accent, fontWeight: '700' }}>‹ Back to Moderator Center</Text></Pressable>
        <Text style={[s.title, { color: t.text }]}>Support inbox</Text>
        <Text style={[s.subtitle, { color: t.textMuted }]}>Read messages sent through Contact Us, reply to users and track each request.</Text>

        <View style={s.filters}>
          {FILTERS.map(value => (
            <Pressable key={value} onPress={() => { setFilter(value); setSelectedId(null); setReply(''); }}
              style={[s.filter, { backgroundColor: filter === value ? t.accent : t.surface, borderColor: t.border }]}>
              <Text style={{ color: filter === value ? t.onAccent : t.text, fontSize: 10, fontWeight: '800' }}>{value.toUpperCase()}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => void load(true)} style={[s.refresh, { borderColor: t.border }]}>
            <Text style={{ color: t.accent, fontSize: 11, fontWeight: '800' }}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
          </Pressable>
        </View>

        {loading ? <ActivityIndicator color={t.accent} style={{ marginTop: 28 }} /> : error ? (
          <View style={[s.empty, { borderColor: t.border }]}><Text style={{ color: t.danger }}>{error}</Text><Pressable onPress={() => void load()}><Text style={{ color: t.accent, marginTop: 12, fontWeight: '800' }}>Try again</Text></Pressable></View>
        ) : tickets.length === 0 ? (
          <View style={[s.empty, { borderColor: t.border }]}><Text style={{ color: t.text, fontWeight: '800' }}>No support requests</Text><Text style={{ color: t.textMuted, marginTop: 5 }}>There are no {filter === 'all' ? '' : filter + ' '}messages in this inbox view.</Text></View>
        ) : tickets.map(ticket => {
          const expanded = selectedId === ticket.id;
          return (
            <View key={ticket.id} style={[s.card, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Pressable onPress={() => { setSelectedId(expanded ? null : ticket.id); setReply(''); }}>
                <View style={s.topRow}>
                  <Text style={[s.topic, { color: t.text }]}>{ticket.topic || 'Support request'}</Text>
                  <View style={[s.status, { backgroundColor: ticket.status === 'open' ? t.danger + '22' : t.accent + '22' }]}>
                    <Text style={{ color: ticket.status === 'open' ? t.danger : t.accent, fontSize: 9, fontWeight: '900' }}>{ticket.status.toUpperCase()}</Text>
                  </View>
                </View>
                <Text style={[s.user, { color: t.textMuted }]}>{ticket.display_name || ticket.username || 'Esogram user'}{ticket.username ? ' · @' + ticket.username : ''}</Text>
                <Text style={[s.user, { color: t.textMuted }]}>{ticket.email || 'No email on profile'} · {dateLabel(ticket.created_at)}</Text>
                <Text numberOfLines={expanded ? undefined : 3} style={[s.message, { color: t.text }]}>{ticket.message}</Text>
                <Text style={{ color: t.accent, fontSize: 10, fontWeight: '800', marginTop: 9 }}>{ticket.replies?.length ? ticket.replies.length + ' REPL' + (ticket.replies.length === 1 ? 'Y' : 'IES') : 'NO REPLIES'} · {expanded ? 'COLLAPSE' : 'OPEN REQUEST'}</Text>
              </Pressable>

              {expanded ? (
                <View style={[s.detail, { borderTopColor: t.border }]}>
                  <Text style={[s.detailLabel, { color: t.textMuted }]}>REQUEST ID · {ticket.id}</Text>
                  {ticket.replies?.map(item => (
                    <View key={item.id} style={[s.replyBubble, { backgroundColor: t.background, borderColor: t.border }]}>
                      <Text style={{ color: item.sender_role === 'user' ? t.textMuted : t.accent, fontSize: 10, fontWeight: '900' }}>{item.sender_role === 'user' ? 'USER' : 'ESOGRAM SUPPORT'} · {dateLabel(item.created_at)}</Text>
                      <Text style={{ color: t.text, fontSize: 13, lineHeight: 19, marginTop: 5 }}>{item.message}</Text>
                    </View>
                  ))}
                  {ticket.status !== 'resolved' && ticket.status !== 'dismissed' ? (
                    <>
                      <TextInput value={reply} onChangeText={setReply} multiline maxLength={4000} placeholder="Write a helpful response…" placeholderTextColor={t.textMuted}
                        style={[s.replyInput, { color: t.text, backgroundColor: t.background, borderColor: t.border }]} />
                      <Pressable disabled={saving || reply.trim().length < 2} onPress={() => void sendReply(ticket)}
                        style={[s.primary, { backgroundColor: t.accent, opacity: saving || reply.trim().length < 2 ? 0.5 : 1 }]}>
                        <Text style={{ color: t.onAccent, fontWeight: '900', fontSize: 12 }}>{saving ? 'SENDING…' : 'SEND REPLY'}</Text>
                      </Pressable>
                    </>
                  ) : null}
                  <View style={s.actions}>
                    {ticket.status !== 'reviewing' && ticket.status !== 'resolved' && <Pressable onPress={() => void changeStatus(ticket, 'reviewing')} style={[s.action, { borderColor: t.border }]}><Text style={{ color: t.accent, fontSize: 10, fontWeight: '800' }}>MARK IN REVIEW</Text></Pressable>}
                    {ticket.status !== 'resolved' && <Pressable onPress={() => void changeStatus(ticket, 'resolved')} style={[s.action, { borderColor: t.border }]}><Text style={{ color: t.accent, fontSize: 10, fontWeight: '800' }}>RESOLVE</Text></Pressable>}
                    {ticket.status !== 'dismissed' && <Pressable onPress={() => void changeStatus(ticket, 'dismissed')} style={[s.action, { borderColor: t.border }]}><Text style={{ color: t.textMuted, fontSize: 10, fontWeight: '800' }}>DISMISS</Text></Pressable>}
                    {(ticket.status === 'resolved' || ticket.status === 'dismissed') && <Pressable onPress={() => void changeStatus(ticket, 'open')} style={[s.action, { borderColor: t.border }]}><Text style={{ color: t.accent, fontSize: 10, fontWeight: '800' }}>REOPEN</Text></Pressable>}
                  </View>
                </View>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 16, paddingBottom: 48 },
  title: { fontSize: 27, fontWeight: '900', marginTop: 15 },
  subtitle: { fontSize: 12, lineHeight: 18, marginTop: 5, marginBottom: 16 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 15, alignItems: 'center' },
  filter: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 18, borderWidth: 1 },
  refresh: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 18, borderWidth: 1 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 11 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  topic: { fontSize: 14, fontWeight: '900', flex: 1 },
  status: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 12 },
  user: { fontSize: 11, marginTop: 5 },
  message: { fontSize: 13, lineHeight: 19, marginTop: 10 },
  detail: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 13, paddingTop: 12 },
  detailLabel: { fontSize: 9, fontWeight: '800', marginBottom: 9 },
  replyBubble: { borderWidth: 1, borderRadius: 10, padding: 11, marginBottom: 8 },
  replyInput: { minHeight: 100, borderWidth: 1, borderRadius: 10, padding: 11, textAlignVertical: 'top', fontSize: 13, marginTop: 8 },
  primary: { alignSelf: 'flex-start', borderRadius: 9, paddingHorizontal: 14, paddingVertical: 11, marginTop: 9 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 12 },
  action: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 8 },
  empty: { borderWidth: 1, borderRadius: 12, padding: 18, marginTop: 8 },
});
