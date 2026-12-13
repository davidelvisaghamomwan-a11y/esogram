/**
 * Voice settings.
 *
 * Route: /settings/voice
 * Deep links: esogram://settings/voice, https://esogram.app/settings/voice
 *
 * Who may send you voice messages, auto-transcription, quality, auto-play, and
 * the two storage actions. The values live in `store/voiceStore.ts`.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useVoiceStore } from '@/store/voiceStore';
import { useDmStore } from '@/store/dmStore';
import { storageLabel, voiceSizeKb, type VoiceAllow } from '@/data/mockVoice';
import { ListRow, Notice, useNotice } from '@/components/profile/ui';
import { confirm } from '@/utils/confirm';
import { goBack } from '@/utils/navigation';

const ALLOW: { key: VoiceAllow; label: string }[] = [
  { key: 'everyone', label: 'Everyone' },
  { key: 'followers', label: 'Followers' },
  { key: 'nobody', label: 'Nobody' },
];

export default function VoiceSettingsRoute() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const settings = useVoiceStore((state) => state.settings);
  const setSetting = useVoiceStore((state) => state.setSetting);
  const clearHistory = useVoiceStore((state) => state.clearHistory);
  const messagesByThread = useDmStore((state) => state.messages);
  const threads = useDmStore((state) => state.threads);
  const { notice, show } = useNotice();

  const voices = threads.flatMap((thread) =>
    (messagesByThread[thread.id] ?? []).filter(
      (message) => message.kind === 'voice' && !message.deleted
    )
  );
  const totalKb = voices.reduce(
    (total, message) => total + voiceSizeKb(message.durationMs ?? 0, settings.quality),
    0
  );

  const clearAll = () => {
    void confirm({
      title: 'Clear voice history?',
      message:
        'Transcripts, played marks and saved speeds are removed. The voice messages in your chats stay.',
      confirmLabel: 'Clear',
      destructive: true,
    }).then((ok) => {
      if (!ok) return;
      clearHistory();
      show('Voice history cleared');
    });
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/settings/messages')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Voice messages</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
        <Text style={[styles.section, { color: theme.textMuted }]}>Who can send you voice messages</Text>
        <View style={styles.segments}>
          {ALLOW.map((option) => {
            const active = settings.allow === option.key;
            return (
              <Pressable
                key={option.key}
                onPress={() => setSetting('allow', option.key)}
                style={[
                  styles.segment,
                  {
                    borderColor: active ? theme.accent : theme.border,
                    backgroundColor: active ? theme.accent : theme.background,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${option.label} can send voice messages`}>
                <Text style={{ color: active ? theme.onAccent : theme.text, fontWeight: '600', fontSize: 13 }}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ListRow
          title="Auto-transcribe voice messages"
          subtitle="Send voice audio to Deepgram to show the words as messages arrive."
          right={
            <Switch
              value={settings.autoTranscribe}
              onValueChange={(value) => setSetting('autoTranscribe', value)}
              trackColor={{ true: theme.accent, false: theme.border }}
            />
          }
        />
        <ListRow
          title="Voice message quality"
          subtitle={settings.quality === 'high' ? 'High — clearer, more data' : 'Low — data saver'}
          onPress={() => setSetting('quality', settings.quality === 'high' ? 'low' : 'high')}
          icon="options-outline"
        />
        <ListRow
          title="Auto-play voice messages"
          subtitle="Play the next voice message when this one ends."
          right={
            <Switch
              value={settings.autoPlay}
              onValueChange={(value) => setSetting('autoPlay', value)}
              trackColor={{ true: theme.accent, false: theme.border }}
            />
          }
        />

        <Text style={[styles.section, { color: theme.textMuted }]}>Storage</Text>
        <ListRow
          title="Manage storage"
          subtitle={`${voices.length} ${voices.length === 1 ? 'voice message' : 'voice messages'} · ${storageLabel(totalKb)} at ${settings.quality} quality`}
          icon="folder-outline"
          onPress={() => show(`${storageLabel(totalKb)} of voice messages`)}
        />
        <ListRow
          title="Clear voice history"
          subtitle="Transcripts, played marks and speeds."
          destructive
          icon="trash-outline"
          onPress={clearAll}
        />
      </ScrollView>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  section: { fontSize: 12, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, textTransform: 'uppercase', letterSpacing: 0.4 },
  segments: { flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  segment: { flex: 1, minHeight: 40, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
