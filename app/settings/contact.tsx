import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SettingsButton, SettingsGroup, SettingsNote, SettingsScreen } from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { submitSupportMessage } from '@/lib/safetyApi';
import { useProfileStore } from '@/store/profileStore';
import { auth } from '@/lib/firebase';

const SUPPORT_EMAIL = 'esogramsupportapp@gmail.com';
type SupportReply = { id: string; message: string; created_at: string; sender_role: 'user' | 'moderator' };
type SupportTicket = { id: string; topic: string; message: string; status: string; created_at: string; replies: SupportReply[] };

export default function ContactUsScreen() {
  const palette = useSettingsPalette();
  const router = useRouter();
  const account = useProfileStore((state) => state.users[state.me]);
  const { notice, show } = useNotice(3200);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const loadTickets = useCallback(async () => {
    try {
      const result = await apiRequest<{ tickets: SupportTicket[] }>('/api/settings/support');
      setTickets(result.tickets ?? []);
    } catch {
      // The form remains usable when request history is temporarily unavailable.
    }
  }, []);
  useFocusEffect(useCallback(() => {
    void loadTickets();
  }, [loadTickets]));

  const send = async () => {
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    if (cleanSubject.length < 3) {
      show('Enter a subject of at least 3 characters.');
      return;
    }
    if (cleanMessage.length < 10) {
      show('Please write at least 10 characters so we can help.');
      return;
    }
    if (sending) return;
    setSending(true);
    setError('');
    try {
      const result = await submitSupportMessage({ subject: cleanSubject, message: cleanMessage });
      setSubject('');
      setMessage('');
      show('Message sent. Your reference is ' + result.id + '.');
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your message could not be sent. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const openEmail = () => {
    const email = auth?.currentUser?.email ?? '';
    const body = message || ('Hello Esogram Support,\n\nUsername: @' + (account?.username ?? '') + '\nAccount email: ' + email);
    const url = 'mailto:' + SUPPORT_EMAIL + '?subject=' + encodeURIComponent(subject || 'Esogram support request') + '&body=' + encodeURIComponent(body);
    void Linking.openURL(url).catch(() => show('Could not open your email app.'));
  };

  return (
    <SettingsScreen title="Contact Us" subtitle="We’re here to help">
      <View style={styles.intro}>
        <Text style={[styles.heading, { color: palette.text }]}>Talk to the Esogram team</Text>
        <Text style={[styles.copy, { color: palette.secondary }]}>
          Send us a message, track your request and read support replies here.
        </Text>
      </View>

      <SettingsGroup footer="Your message is linked to your signed-in Esogram account. Never include your password or verification codes.">
        <View style={styles.account}>
          <Text style={[styles.label, { color: palette.secondary }]}>CONTACTING US AS</Text>
          <Text style={[styles.accountName, { color: palette.text }]}>{account?.displayName || account?.username || 'Esogram user'}</Text>
          <Text style={[styles.accountEmail, { color: palette.secondary }]}>{auth?.currentUser?.email || 'Signed-in account'}</Text>
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: palette.secondary }]}>SUBJECT</Text>
          <TextInput
            value={subject}
            onChangeText={setSubject}
            editable={!sending}
            maxLength={80}
            placeholder="What do you need help with?"
            placeholderTextColor={palette.secondary}
            returnKeyType="next"
            style={[styles.input, { color: palette.text, backgroundColor: palette.input, borderColor: palette.border }]}
          />
          <Text style={[styles.count, { color: palette.secondary }]}>{subject.length}/80</Text>
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: palette.secondary }]}>MESSAGE</Text>
          <TextInput
            value={message}
            onChangeText={setMessage}
            editable={!sending}
            maxLength={4000}
            multiline
            textAlignVertical="top"
            placeholder="Tell us how we can help. Include what happened and any steps to reproduce it."
            placeholderTextColor={palette.secondary}
            style={[styles.message, { color: palette.text, backgroundColor: palette.input, borderColor: palette.border }]}
          />
          <Text style={[styles.count, { color: palette.secondary }]}>{message.length}/4000</Text>
        </View>
      </SettingsGroup>

      {error ? <Text accessibilityLiveRegion="polite" style={[styles.error, { color: palette.danger }]}>{error}</Text> : null}
      <View style={styles.actions}>
        <SettingsButton
          label={sending ? 'Sending…' : 'Send Message'}
          onPress={() => void send()}
          disabled={sending || subject.trim().length < 3 || message.trim().length < 10}
        />
      </View>
      <Pressable onPress={() => router.push('/settings/support-requests' as any)} style={styles.historyLink}>
        <Text style={[styles.emailLinkText, { color: palette.accent }]}>View your support requests and replies</Text>
      </Pressable>

      <View style={styles.history}>
        <Text style={[styles.emailTitle, { color: palette.text }]}>Your support requests</Text>
        {tickets.length === 0 ? (
          <Text style={[styles.historyEmpty, { color: palette.secondary }]}>Your submitted requests and support replies will appear here.</Text>
        ) : tickets.map((ticket) => (
          <View key={ticket.id} style={[styles.ticket, { borderColor: palette.border, backgroundColor: palette.input }]}>
            <View style={styles.ticketTop}>
              <Text style={[styles.ticketTopic, { color: palette.text }]}>{ticket.topic}</Text>
              <Text style={[styles.ticketStatus, { color: ticket.status === 'resolved' ? palette.accent : palette.secondary }]}>{ticket.status.toUpperCase()}</Text>
            </View>
            <Text style={[styles.ticketMessage, { color: palette.text }]}>{ticket.message}</Text>
            {ticket.replies?.map((item) => (
              <View key={item.id} style={[styles.ticketReply, { borderLeftColor: palette.accent }]}>
                <Text style={[styles.ticketReplyLabel, { color: palette.accent }]}>{item.sender_role === 'user' ? 'YOU' : 'ESOGRAM SUPPORT'}</Text>
                <Text style={[styles.ticketMessage, { color: palette.text }]}>{item.message}</Text>
              </View>
            ))}
          </View>
        ))}
      </View>
      <View style={styles.emailPanel}>
        <Text style={[styles.emailTitle, { color: palette.text }]}>Prefer email?</Text>
        <Text style={[styles.email, { color: palette.accent }]}>{SUPPORT_EMAIL}</Text>
        <Pressable onPress={openEmail} accessibilityRole="link" style={styles.emailLink}>
          <Text style={[styles.emailLinkText, { color: palette.accent }]}>Open email app</Text>
        </Pressable>
      </View>
      <SettingsNote text="Support requests are stored securely with your account so the team can review them. Response times may vary." icon="shield-checkmark-outline" />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  intro: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 6 },
  heading: { fontSize: 20, fontWeight: '900' },
  copy: { fontSize: 13, lineHeight: 19 },
  account: { padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#8884', gap: 4 },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  accountName: { fontSize: 15, fontWeight: '800' },
  accountEmail: { fontSize: 12 },
  field: { paddingHorizontal: 16, paddingVertical: 12, gap: 7 },
  input: { minHeight: 46, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 12, fontSize: 14 },
  message: { minHeight: 150, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 12, fontSize: 14, lineHeight: 20 },
  count: { fontSize: 10, alignSelf: 'flex-end' },
  actions: { paddingHorizontal: 16, paddingTop: 16 },
  error: { paddingHorizontal: 16, paddingTop: 10, fontSize: 12 },
  history: { paddingHorizontal: 16, paddingTop: 16, gap: 9 },
  historyEmpty: { fontSize: 12, lineHeight: 18 },
  ticket: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 11, gap: 6 },
  ticketTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  ticketTopic: { fontSize: 13, fontWeight: '800', flex: 1 },
  ticketStatus: { fontSize: 9, fontWeight: '900' },
  ticketMessage: { fontSize: 12, lineHeight: 18 },
  ticketReply: { borderLeftWidth: 2, paddingLeft: 9, marginTop: 7, gap: 4 },
  ticketReplyLabel: { fontSize: 9, fontWeight: '900' },
  emailPanel: { padding: 16, gap: 6 },
  emailTitle: { fontSize: 14, fontWeight: '800' },
  email: { fontSize: 14, fontWeight: '700' },
  emailLink: { alignSelf: 'flex-start', paddingVertical: 6 },
  emailLinkText: { fontSize: 13, fontWeight: '800' },
  historyLink: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
});
