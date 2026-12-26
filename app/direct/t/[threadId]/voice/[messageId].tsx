/**
 * One voice message, full screen.
 *
 * Route: /direct/t/:threadId/voice/:messageId
 * Deep links:
 *   esogram://direct/t/123/voice/456
 *   https://esogram.app/direct/t/123/voice/456
 *
 * The bubble in the chat is the quick player; this screen is the one you open
 * from the history list or a link: big waveform, speed, transcription and the
 * way back to the conversation.
 */
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useVoiceAudioSource } from '@/lib/useVoiceAudioSource';
import { useBackgroundAudio } from '@/lib/useBackgroundAudio';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useDmStore } from '@/store/dmStore';
import { useVoiceStore } from '@/store/voiceStore';
import { voiceClock, waveformFor } from '@/data/mockVoice';
import { Notice, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

export default function VoicePlayerRoute() {
  const { threadId, messageId } = useLocalSearchParams<{ threadId: string; messageId: string }>();
  return <VoicePlayer threadId={String(threadId)} messageId={String(messageId)} />;
}

function VoicePlayer({ threadId, messageId }: { threadId: string; messageId: string }) {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const message = useDmStore((state) =>
    (state.messages[threadId] ?? []).find((item) => item.id === messageId)
  );
  const player = useAudioPlayer(useVoiceAudioSource(message?.media));
  const status = useAudioPlayerStatus(player);
  useBackgroundAudio(player, status.playing, { title: 'Voice message', artist: message?.senderId });
  const speed = useVoiceStore((state) => state.speeds[messageId] ?? 1);
  const transcription = useVoiceStore((state) => state.transcriptions[messageId]);
  const transcribing = useVoiceStore((state) => state.transcribing[messageId]);
  const transcriptionError = useVoiceStore((state) => state.transcriptionErrors[messageId]);
  const requestTranscription = useVoiceStore((state) => state.requestTranscription);
  const hideTranscription = useVoiceStore((state) => state.hideTranscription);
  const cycleSpeed = useVoiceStore((state) => state.cycleSpeed);
  const { notice, show } = useNotice();
  const bars = useMemo(() => waveformFor(messageId, 40), [messageId]);

  const durationMs = status.duration ? status.duration * 1000 : (message?.durationMs ?? 0);
  const progress = durationMs ? Math.min(1, (status.currentTime * 1000) / durationMs) : 0;

  useEffect(() => {
    try {
      player.setPlaybackRate(speed);
    } catch {
      // Not loaded yet.
    }
  }, [speed, player, status.isLoaded]);

  if (!message) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <View style={styles.header}>
          <Pressable onPress={() => goBack('/direct/inbox')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </Pressable>
          <Text style={[styles.title, { color: theme.text }]}>Voice message</Text>
        </View>
        <Text style={[styles.empty, { color: theme.textMuted }]}>This voice message is gone.</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack(`/direct/t/${threadId}`)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Voice message</Text>
        <Pressable
          onPress={() => go(`/direct/t/${threadId}`)}
          style={styles.headerAction}
          accessibilityRole="button">
          <Text style={[styles.headerActionText, { color: theme.accent }]}>Open chat</Text>
        </Pressable>
      </View>

      <View style={{ padding: 20, gap: 18, paddingBottom: safeBottom + 20 }}>
        <Text style={[styles.from, { color: theme.textMuted }]}>
          {message.senderId} · {voiceClock(message.durationMs)}
        </Text>

        <View style={styles.wave}>
          {bars.map((height, index) => {
            const heard = index / bars.length <= progress;
            return (
              <View
                key={index}
                style={{
                  flex: 1,
                  height: height * 2.2,
                  borderRadius: 3,
                  backgroundColor: heard ? theme.accent : theme.border,
                }}
              />
            );
          })}
        </View>

        <View style={styles.controls}>
          <Pressable
            onPress={() => (status.playing ? player.pause() : player.play())}
            style={[styles.play, { backgroundColor: theme.dmOwnBubble }]}
            accessibilityRole="button"
            accessibilityLabel={status.playing ? 'Pause' : 'Play'}>
            <Ionicons name={status.playing ? 'pause' : 'play'} size={28} color="#FFFFFF" />
          </Pressable>
          <Text style={[styles.time, { color: theme.text }]}>
            {status.playing
              ? voiceClock(Math.max(0, durationMs - status.currentTime * 1000))
              : voiceClock(durationMs)}
          </Text>
          <Pressable
            onPress={() => {
              const next = cycleSpeed(messageId);
              try {
                player.setPlaybackRate(next);
              } catch {
                // The effect sets it when the sound loads.
              }
            }}
            style={[styles.speed, { backgroundColor: speed === 1 ? theme.dmInput : theme.background, borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel={`Speed ${speed}x`}>
            <Text style={[styles.speedText, { color: speed === 1 ? theme.text : theme.accent }]}>{speed}x</Text>
          </Pressable>
        </View>

        {transcribing ? (
          <Text style={[styles.transcript, { color: theme.textMuted }]}>Transcribing…</Text>
        ) : transcription ? (
          <View style={[styles.transcriptCard, { backgroundColor: theme.surface }]}>
            <Text style={[styles.transcript, { color: theme.text }]}>{transcription}</Text>
            <Pressable onPress={() => hideTranscription(messageId)} accessibilityRole="button">
              <Text style={[styles.link, { color: theme.textMuted }]}>Hide transcription</Text>
            </Pressable>
          </View>
        ) : (
          <>
          {transcriptionError ? <Text style={[styles.transcript, { color: theme.textMuted }]}>{transcriptionError}</Text> : null}
          <Pressable
            onPress={() => requestTranscription(messageId)}
            style={[styles.transcribeButton, { borderColor: theme.border }]}
            accessibilityRole="button">
            <Ionicons name="text-outline" size={18} color={theme.text} />
            <Text style={[styles.transcribeText, { color: theme.text }]}>Transcribe</Text>
          </Pressable>
          </>
        )}

        <Pressable
          onPress={() => {
            void show('Forward opens the picker');
            go(`/direct/forward/${message.id}`);
          }}
          style={[styles.row, { borderTopColor: theme.border }]}
          accessibilityRole="button">
          <Ionicons name="arrow-redo-outline" size={20} color={theme.text} />
          <Text style={[styles.rowText, { color: theme.text }]}>Forward</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            useDmStore.getState().deleteMessage(threadId, messageId);
            show('Voice message deleted');
            goBack(`/direct/t/${threadId}`);
          }}
          style={[styles.row, { borderTopColor: theme.border }]}
          accessibilityRole="button">
          <Ionicons name="trash-outline" size={20} color={theme.danger} />
          <Text style={[styles.rowText, { color: theme.danger }]}>Delete voice message</Text>
        </Pressable>
      </View>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  headerAction: { paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  headerActionText: { fontSize: 14, fontWeight: '600' },
  empty: { padding: 24, fontSize: 14 },
  from: { fontSize: 12 },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 70 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  play: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  time: { fontSize: 20, fontWeight: '700' },
  speed: { marginLeft: 'auto', minWidth: 46, height: 30, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  speedText: { fontSize: 13, fontWeight: '700' },
  transcriptCard: { borderRadius: 12, padding: 12, gap: 8 },
  transcript: { fontSize: 14, lineHeight: 20, fontStyle: 'italic' },
  link: { fontSize: 12, fontWeight: '600' },
  transcribeButton: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14 },
  transcribeText: { fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderTopWidth: StyleSheet.hairlineWidth },
  rowText: { fontSize: 15, fontWeight: '600' },
});
