/**
 * The voice message bubble.
 *
 * Design, from the brief:
 *   - 220 px wide, wider than a text bubble, so the waveform has room
 *   - a 32 px round Play button on the left, easy for a thumb
 *   - 24 px waveform: grey bars for the part you have not heard, white (own)
 *     or black (other) for the part you have
 *   - the length under the wave, 12 px grey, counts down while it plays
 *   - the 1x chip on the right cycles 1x -> 1.5x -> 2x and turns blue when not 1x
 *   - a transcription, when you ask for one, sits under the wave
 *
 * Playback is `expo-audio` (expo-av was removed in SDK 54). One voice message
 * plays at a time: the store's `playingId` pauses the previous one.
 */
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useVoiceAudioSource } from '@/lib/useVoiceAudioSource';
import { useBackgroundAudio } from '@/lib/useBackgroundAudio';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import type { DmMessage } from '@/lib/dmData';
import { go } from '@/utils/navigation';
import { voiceClock, waveformFor } from '@/data/mockVoice';
import { useVoiceStore } from '@/store/voiceStore';

export function VoiceBubble({
  message,
  mine,
  ownBubble,
  otherBubble,
  ownText,
  otherText,
}: {
  message: DmMessage;
  mine: boolean;
  ownBubble: string;
  otherBubble: string;
  ownText: string;
  otherText: string;
}) {
  const theme = useTheme();
  const player = useAudioPlayer(useVoiceAudioSource(message.media));
  const status = useAudioPlayerStatus(player);
  const played = useVoiceStore((state) => Boolean(state.played[message.id]));
  const transcription = useVoiceStore((state) => state.transcriptions[message.id]);
  const transcribing = useVoiceStore((state) => state.transcribing[message.id]);
  const transcriptionError = useVoiceStore((state) => state.transcriptionErrors[message.id]);
  const speed = useVoiceStore((state) => state.speeds[message.id] ?? 1);
  const settings = useVoiceStore((state) => state.settings);
  const markPlayed = useVoiceStore((state) => state.markPlayed);
  const setPlaying = useVoiceStore((state) => state.setPlaying);
  const cycleSpeed = useVoiceStore((state) => state.cycleSpeed);
  const requestTranscription = useVoiceStore((state) => state.requestTranscription);
  const hideTranscription = useVoiceStore((state) => state.hideTranscription);

  const scale = useRef(new Animated.Value(1)).current;
  const bars = useMemo(() => waveformFor(message.id), [message.id]);
  // The message's own length is the truth: a demo clip can be longer than the
  // voice note it stands for.
  const durationMs = message.durationMs ?? (status.duration ? status.duration * 1000 : 0);
  const progress = durationMs ? Math.min(1, (status.currentTime * 1000) / durationMs) : 0;
  const playing = status.playing;
  useBackgroundAudio(player, playing, { title: 'Voice message', artist: message.senderId });
  const textColor = mine ? ownText : otherText;
  const playedColor = mine ? '#FFFFFF' : '#000000';

  // Auto-transcribe, when the setting is on and there is no text yet.
  useEffect(() => {
    if (message.deleted || message.status === 'sending' || message.status === 'failed' || !settings.autoTranscribe || transcription || transcribing || transcriptionError) return;
    requestTranscription(message.id);
  }, [settings.autoTranscribe, transcription, transcribing, transcriptionError, message.id, message.deleted, message.status, requestTranscription]);

  // The 1x chip changes the rate of the sound that is already loaded.
  useEffect(() => {
    try {
      player.setPlaybackRate(speed);
    } catch {
      // A rate change before the sound loads is ignored.
    }
  }, [speed, player, status.isLoaded]);

  useEffect(() => {
    if (!status.didJustFinish) return;
    markPlayed(message.id);
    setPlaying(null);
    player.seekTo(0);
  }, [status.didJustFinish, markPlayed, setPlaying, message.id, player]);

  const toggle = () => {
    if (!message.media) return;
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.88, duration: 80, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 6 }),
    ]).start();
    Haptics.selectionAsync().catch(() => {});
    if (playing) {
      player.pause();
      setPlaying(null);
    } else {
      const current = useVoiceStore.getState().playingId;
      if (current && current !== message.id) setPlaying(null);
      player.play();
      setPlaying(message.id);
    }
  };

  if (message.deleted) {
    return (
      <Text style={[styles.deleted, { color: textColor }]}>
        {mine ? 'You deleted this voice message' : `${message.senderId} deleted this voice message`}
      </Text>
    );
  }

  return (
    <View style={{ width: 220 }}>
      {message.forwarded ? (
        <Text style={[styles.forwarded, { color: textColor }]}>Forwarded</Text>
      ) : null}
      <View style={styles.row}>
        <Animated.View style={{ transform: [{ scale }] }}>
          <Pressable
            onPress={toggle}
            style={[styles.playButton, { backgroundColor: mine ? '#FFFFFF' : '#000000' }]}
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Pause voice message' : 'Play voice message'}>
            <Ionicons name={playing ? 'pause' : 'play'} size={16} color={mine ? ownBubble : '#FFFFFF'} />
          </Pressable>
        </Animated.View>

        <View style={styles.wave}>
          {bars.map((height, index) => {
            const heard = index / bars.length <= progress || played;
            return (
              <View
                key={index}
                style={{
                  width: 2.5,
                  height,
                  borderRadius: 2,
                  backgroundColor: heard ? playedColor : mine ? 'rgba(255,255,255,0.45)' : '#B0B0B0',
                  opacity: playing && index / bars.length > progress ? 0.75 : 1,
                }}
              />
            );
          })}
        </View>
      </View>

      <View style={styles.metaRow}>
        <Text style={[styles.meta, { color: mine ? 'rgba(255,255,255,0.85)' : '#737373' }]}>
          {playing || status.currentTime > 0
            ? voiceClock(Math.max(0, durationMs - status.currentTime * 1000))
            : voiceClock(durationMs)}
          {' · Voice message'}
        </Text>
        <Pressable
          onPress={() => {
            const next = cycleSpeed(message.id);
            Haptics.selectionAsync().catch(() => {});
            try {
              player.setPlaybackRate(next);
            } catch {
              // Not playing yet: the effect sets the rate on the next play.
            }
          }}
          style={[
            styles.speed,
            { backgroundColor: speed === 1 ? (mine ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.07)') : '#FFFFFF' },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Playback speed ${speed}x. Tap to change`}>
          <Text style={[styles.speedText, { color: speed === 1 ? textColor : theme.accent }]}>
            {speed}x
          </Text>
        </Pressable>
      </View>

      {/* Transcription */}
      {transcribing ? (
        <Text style={[styles.transcript, { color: mine ? 'rgba(255,255,255,0.8)' : theme.textMuted }]}>
          Transcribing…
        </Text>
      ) : transcription ? (
        <View style={styles.transcriptBlock}>
          <Text style={[styles.transcript, { color: textColor }]}>{transcription}</Text>
          <Pressable
            onPress={() => hideTranscription(message.id)}
            accessibilityRole="button"
            accessibilityLabel="Hide transcription">
            <Text style={[styles.hide, { color: mine ? 'rgba(255,255,255,0.8)' : theme.textMuted }]}>
              Hide transcription
            </Text>
          </Pressable>
        </View>
      ) : transcriptionError ? (
        <Text style={[styles.transcript, { color: textColor }]}>{transcriptionError}</Text>
      ) : null}
    </View>
  );
}

/** Small helper for the long-press sheet: does this message need a transcript? */
export function voiceTranscriptAction(
  id: string,
  hasTranscript: boolean,
  request: (id: string) => void
): { label: string; run: () => void } {
  return {
    label: hasTranscript ? 'Hide transcription' : 'Transcribe',
    run: () => request(id),
  };
}

/** Opens the full voice player screen for a message (deep link target). */
export function openVoicePlayer(threadId: string, messageId: string): void {
  go(`/direct/t/${threadId}/voice/${messageId}`);
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  playButton: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  wave: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2, height: 24 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, paddingLeft: 40 },
  meta: { fontSize: 12 },
  speed: { minWidth: 34, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  speedText: { fontSize: 12, fontWeight: '700' },
  transcript: { fontSize: 12, lineHeight: 17, marginTop: 8, fontStyle: 'italic' },
  transcriptBlock: { gap: 4 },
  hide: { fontSize: 11, fontWeight: '600' },
  forwarded: { fontSize: 11, fontWeight: '700', opacity: 0.8, marginBottom: 6 },
  deleted: { fontSize: 14, fontStyle: 'italic', opacity: 0.9 },
});
