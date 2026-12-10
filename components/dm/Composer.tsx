/**
 * The floating composer.
 *
 * Instagram keeps this light: a pill with the field in the middle and the
 * actions inside it, so the next message is one thumb away. Empty field shows
 * the mic; typed text turns it into a blue Send. A reply sits above the pill
 * with a quote and a close button.
 *
 * Voice notes use `expo-audio` (expo-av was removed in SDK 54).
 */
import { Ionicons } from '@expo/vector-icons';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTheme } from '@/lib/theme';
import type { DmMessage } from '@/lib/dmData';
import { duration, previewOf } from '@/lib/dm/format';

const QUICK_EMOJIS = ['❤️', '😂', '😍', '🙌', '🔥', '👏', '🥐', '✈️'];

export function Composer({
  value,
  onChangeText,
  onSend,
  onPickPhoto,
  onPickCamera,
  onAttach,
  onSendVoice,
  replyingTo,
  onCancelReply,
  onNotice,
  onTyping,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onPickPhoto: () => void;
  onPickCamera: () => void;
  /** Opens the sheet with camera, posts, reels, location and profile. */
  onAttach: () => void;
  onSendVoice: (uri: string, durationMs: number) => void;
  replyingTo: DmMessage | null;
  onCancelReply: () => void;
  onNotice: (message: string) => void;
  onTyping?: () => void;
}) {
  const theme = useTheme();
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelRef = useRef(false);
  const inputRef = useRef<TextInput>(null);

  const canSend = value.trim().length > 0;

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    []
  );

  const startRecording = async () => {
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        onNotice('Allow the microphone to send voice messages.');
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      cancelRef.current = false;
      recorder.record();
      setSeconds(0);
      setRecording(true);
      timer.current = setInterval(() => setSeconds((value) => value + 1), 1000);
    } catch {
      onNotice('Could not start the microphone.');
    }
  };

  const stopRecording = async (send: boolean) => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setRecording(false);
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (send && !cancelRef.current && uri) {
        onSendVoice(uri, Math.max(1, seconds) * 1000);
      }
    } catch {
      onNotice('Could not save the voice message.');
    }
  };

  const cancelRecording = async () => {
    cancelRef.current = true;
    await stopRecording(false);
  };

  return (
    <View style={[styles.wrap, { backgroundColor: theme.background }]}>
      {replyingTo ? (
        <View style={[styles.replyBar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.replyName, { color: theme.text }]}>Replying to {replyingTo.senderId}</Text>
            <Text style={[styles.replyText, { color: theme.textMuted }]} numberOfLines={1}>
              {previewOf(replyingTo)}
            </Text>
          </View>
          <Pressable
            onPress={onCancelReply}
            style={styles.replyClose}
            accessibilityRole="button"
            accessibilityLabel="Cancel reply">
            <Ionicons name="close" size={18} color={theme.textMuted} />
          </Pressable>
        </View>
      ) : null}

      {emojiOpen ? (
        <View style={styles.emojiRow}>
          {QUICK_EMOJIS.map((emoji) => (
            <Pressable
              key={emoji}
              onPress={() => onChangeText(value + emoji)}
              style={styles.emojiButton}
              accessibilityRole="button"
              accessibilityLabel={`Add ${emoji}`}>
              <Text style={styles.emojiText}>{emoji}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {recording ? (
        <View style={[styles.pill, { backgroundColor: theme.dmInput }]}>
          <View style={[styles.redDot, { backgroundColor: theme.danger }]} />
          <Text style={[styles.timer, { color: theme.text }]}>{duration(seconds * 1000)}</Text>
          <Text style={[styles.recordingText, { color: theme.textMuted }]}>Recording voice message</Text>
          <Pressable
            onPress={() => void cancelRecording()}
            style={styles.pillIcon}
            accessibilityRole="button"
            accessibilityLabel="Cancel recording">
            <Ionicons name="trash-outline" size={21} color={theme.text} />
          </Pressable>
          <Pressable
            onPress={() => void stopRecording(true)}
            style={[styles.sendButton, { backgroundColor: theme.dmOwnBubble }]}
            accessibilityRole="button"
            accessibilityLabel="Send voice message">
            <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      ) : (
        <View style={styles.row}>
          <Pressable
            onPress={onAttach}
            style={[styles.sideButton, { backgroundColor: theme.dmInput }]}
            accessibilityRole="button"
            accessibilityLabel="Add to message">
            <Ionicons name="add" size={26} color={theme.text} />
          </Pressable>

          <View style={[styles.pill, { backgroundColor: theme.dmInput }]}>
            <Pressable
              onPress={() => setEmojiOpen((open) => !open)}
              style={styles.pillIcon}
              accessibilityRole="button"
              accessibilityLabel="Emoji">
              <Ionicons
                name={emojiOpen ? 'happy' : 'happy-outline'}
                size={23}
                color={theme.text}
              />
            </Pressable>
            <TextInput
              ref={inputRef}
              value={value}
              onChangeText={(text) => {
                onChangeText(text);
                onTyping?.();
              }}
              placeholder="Message…"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text }]}
              multiline
              maxLength={1000}
              onFocus={() => setEmojiOpen(false)}
              returnKeyType="default"
            />
            {canSend ? (
              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  onSend();
                }}
                style={styles.sendTextButton}
                accessibilityRole="button"
                accessibilityLabel="Send message">
                <Text style={[styles.sendLabel, { color: theme.accent }]}>Send</Text>
              </Pressable>
            ) : (
              <>
                <Pressable
                  onPress={onPickPhoto}
                  style={styles.pillIcon}
                  accessibilityRole="button"
                  accessibilityLabel="Choose a photo">
                  <Ionicons name="image-outline" size={22} color={theme.text} />
                </Pressable>
                <Pressable
                  onPress={() => void startRecording()}
                  style={styles.pillIcon}
                  accessibilityRole="button"
                  accessibilityLabel="Record a voice message">
                  <Ionicons name="mic-outline" size={23} color={theme.text} />
                </Pressable>
              </>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 6, paddingBottom: Platform.OS === 'ios' ? 6 : 8 },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 10,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  replyName: { fontSize: 12, fontWeight: '700' },
  replyText: { fontSize: 12, marginTop: 1 },
  replyClose: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  emojiRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  emojiButton: { padding: 4 },
  emojiText: { fontSize: 24 },
  row: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 8, gap: 6 },
  sideButton: {
    width: 40,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  pill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: 24,
    minHeight: 44,
    maxHeight: 132,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  pillIcon: {
    width: 36,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    paddingTop: 10,
    paddingBottom: 10,
    paddingHorizontal: 4,
    maxHeight: 118,
  },
  sendTextButton: { minWidth: 56, height: 40, alignItems: 'center', justifyContent: 'center' },
  sendLabel: { fontSize: 15, fontWeight: '700' },
  redDot: { width: 10, height: 10, borderRadius: 5, marginHorizontal: 8 },
  timer: { fontSize: 13, fontWeight: '600', minWidth: 38 },
  recordingText: { flex: 1, fontSize: 13 },
  sendButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
});
