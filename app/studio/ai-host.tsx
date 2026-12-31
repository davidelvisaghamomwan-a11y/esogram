import { useAndroidBackFallback } from '@/hooks/useAndroidBackFallback';
/**
 * AI host: one persona per creator, with an avatar and a chat.
 *
 * The host answers in the creator's tone and uses the "knowledge" field for
 * facts (shop items, live times). The server keeps the avatar and the counts;
 * this screen only creates and chats.
 */
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { goBack } from '@/utils/navigation';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useAiStudioStore } from '@/store/aiStudioStore';
import { useNotificationStore } from '@/store/notificationStore';

export default function AiHostScreen() {
  useAndroidBackFallback('/studio');
  const theme = useTheme();
  const router = useRouter();
  const { gutter, contentMax, safeBottom } = useLayout();
  const host = useAiStudioStore((store) => store.host);
  const loading = useAiStudioStore((store) => store.hostLoading);
  const busy = useAiStudioStore((store) => store.hostBusy);
  const chat = useAiStudioStore((store) => store.hostChat);
  const loadHost = useAiStudioStore((store) => store.loadHost);
  const createHost = useAiStudioStore((store) => store.createHost);
  const send = useAiStudioStore((store) => store.sendHostMessage);

  const [name, setName] = useState('AI Alex');
  const [personality, setPersonality] = useState('Funny, energetic, talks about fashion');
  const [knowledge, setKnowledge] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    loadHost();
  }, [loadHost]);

  const make = async () => {
    setError('');
    try {
      await createHost({ name: name.trim(), personality: personality.trim(), knowledge: knowledge.trim() });
      useNotificationStore.getState().flash('AI host is ready');
    } catch (e) {
      const text = e instanceof Error ? e.message : 'Could not create the host';
      setError(text);
    }
  };

  const talk = async () => {
    const text = message.trim();
    if (!text) return;
    setMessage('');
    await send(text);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={{ padding: gutter, paddingBottom: safeBottom + 32, maxWidth: contentMax, width: '100%', alignSelf: 'center' }}
          keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Pressable onPress={() => goBack('/studio')} accessibilityRole="button" accessibilityLabel="Go back" style={styles.back}>
              <Ionicons name="chevron-back" size={26} color={theme.text} />
            </Pressable>
            <Text style={[styles.title, { color: theme.text }]}>AI host</Text>
            <View style={[styles.aiBadge, { backgroundColor: theme.ai }]}>
              <Text style={styles.aiBadgeText}>AI</Text>
            </View>
          </View>

          {loading ? <ActivityIndicator color={theme.ai} style={{ marginTop: 24 }} /> : null}

          {!host && !loading ? (
            <>
              <Text style={[styles.help, { color: theme.textMuted }]}>
                Your host talks to viewers in your live and answers chat in your tone. It never pretends to be you.
              </Text>
              <Text style={[styles.label, { color: theme.text }]}>Name</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
                placeholder="AI Alex"
                placeholderTextColor={theme.textMuted}
                accessibilityLabel="Host name"
              />
              <Text style={[styles.label, { color: theme.text }]}>Personality</Text>
              <TextInput
                value={personality}
                onChangeText={setPersonality}
                multiline
                style={[styles.input, styles.multiline, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
                placeholder="Funny, upbeat, loves street style"
                placeholderTextColor={theme.textMuted}
                accessibilityLabel="Host personality"
              />
              <Text style={[styles.label, { color: theme.text }]}>What it must know</Text>
              <TextInput
                value={knowledge}
                onChangeText={setKnowledge}
                multiline
                style={[styles.input, styles.multiline, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
                placeholder="My shop sells hoodies. I go live every Friday at 8pm."
                placeholderTextColor={theme.textMuted}
                accessibilityLabel="Host knowledge"
              />
              {error ? <Text style={{ color: theme.danger, fontSize: 13, marginTop: 10 }}>{error}</Text> : null}
              <Pressable
                onPress={make}
                disabled={busy}
                accessibilityRole="button"
                style={[styles.primary, { backgroundColor: busy ? theme.aiSurface : theme.ai }]}>
                {busy ? <ActivityIndicator size="small" color={theme.ai} /> : <Ionicons name="sparkles" size={16} color="#FFFFFF" />}
                <Text style={[styles.primaryText, { color: busy ? theme.ai : '#FFFFFF' }]}>
                  {busy ? 'Making the avatar…' : 'Create AI host'}
                </Text>
              </Pressable>
            </>
          ) : null}

          {host ? (
            <>
              <View style={[styles.hostCard, { backgroundColor: theme.aiSurface, borderColor: theme.border }]}>
                {host.avatarUrl ? (
                  <Image source={{ uri: host.avatarUrl }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: theme.ai }]}>
                    <Ionicons name="sparkles" size={22} color="#FFFFFF" />
                  </View>
                )}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.hostName, { color: theme.text }]}>{host.name}</Text>
                  <Text style={[styles.hostMeta, { color: theme.textMuted }]} numberOfLines={2}>
                    {host.personality}
                  </Text>
                  <Text style={[styles.hostMeta, { color: theme.textMuted }]}>
                    {host.totalChats} chats · {host.totalLives} lives
                  </Text>
                </View>
              </View>

              <Text style={[styles.label, { color: theme.text }]}>Try a chat</Text>
              {chat.length === 0 ? (
                <Text style={[styles.help, { color: theme.textMuted }]}>
                  Ask something a viewer would ask, for example: “What hoodie should I buy?”
                </Text>
              ) : null}
              {chat.map((item, index) => (
                <View
                  key={`${index}-${item.text.slice(0, 8)}`}
                  style={[
                    styles.bubble,
                    item.from === 'me'
                      ? { backgroundColor: theme.ai, alignSelf: 'flex-end' }
                      : { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, alignSelf: 'flex-start' },
                  ]}>
                  <Text style={{ color: item.from === 'me' ? '#FFFFFF' : theme.text, fontSize: 14, lineHeight: 20 }}>
                    {item.text}
                  </Text>
                </View>
              ))}
              {busy ? <ActivityIndicator color={theme.ai} style={{ alignSelf: 'flex-start', marginTop: 8 }} /> : null}

              <View style={styles.composer}>
                <TextInput
                  value={message}
                  onChangeText={setMessage}
                  placeholder="Write a message…"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { flex: 1, color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
                  accessibilityLabel="Message to the AI host"
                />
                <Pressable
                  onPress={talk}
                  disabled={busy || !message.trim()}
                  accessibilityRole="button"
                  accessibilityLabel="Send"
                  style={[styles.send, { backgroundColor: theme.ai, opacity: busy || !message.trim() ? 0.5 : 1 }]}>
                  <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
                </Pressable>
              </View>
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, marginBottom: 8 },
  back: { width: 40, height: 48, alignItems: 'flex-start', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '700' },
  aiBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  aiBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  help: { fontSize: 13, lineHeight: 19, marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '700', marginTop: 14, marginBottom: 6 },
  input: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  multiline: { minHeight: 76, textAlignVertical: 'top' },
  primary: {
    marginTop: 18,
    height: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryText: { fontSize: 15, fontWeight: '700' },
  hostCard: {
    flexDirection: 'row',
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    padding: 16,
  },
  avatar: { width: 56, height: 56, borderRadius: 28 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  hostName: { fontSize: 16, fontWeight: '700' },
  hostMeta: { fontSize: 12, lineHeight: 17 },
  bubble: { maxWidth: '86%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, marginTop: 8 },
  composer: { flexDirection: 'row', gap: 8, marginTop: 16, alignItems: 'center' },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
