/**
 * The floating composer.
 *
 * Instagram keeps this light: a pill with the field in the middle and the
 * actions inside it, so the next message is one thumb away. Empty field shows
 * the mic; typed text turns it into a blue Send. A reply sits above the pill
 * with a quote and a close button.
 *
 * Voice recording (hold the mic):
 *   - the whole bar turns into a 56 px recording bar: red dot, live waveform,
 *     bold timer, "Slide to cancel" and a lock
 *   - release under 1 s: discarded, "Hold to record longer"
 *   - release after 1 s: sent at once
 *   - slide left past 90 px: cancelled with a haptic
 *   - slide up past 50 px: locked, hands free, with pause / send / cancel
 *   - 60 s: stops and sends by itself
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
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  Linking,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTheme } from '@/lib/theme';
import type { DmMessage } from '@/lib/dmData';
import { previewOf } from '@/lib/dm/format';
import { MAX_VOICE_MS, MIN_VOICE_MS, voiceClock } from '@/data/mockVoice';

const QUICK_EMOJIS = ['❤️', '😂', '😍', '🙌', '🔥', '👏', '🥐', '✈️'];
const BAR_COUNT = 22;

export function Composer({
  value,
  onChangeText,
  onSend,
  onPickCamera,
  onQuickHeart,
  onAttach,
  onSendVoice,
  replyingTo,
  onCancelReply,
  onNotice,
  onTyping,
  onOpenStickers,
  autoRecord = false,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onPickCamera: () => void;
  /** The heart beside the field: sends a ❤️ at once, like a like. */
  onQuickHeart: () => void;
  /** Opens the sheet with camera, posts, reels, location and profile. */
  onAttach: () => void;
  onSendVoice: (uri: string, durationMs: number) => void;
  replyingTo: DmMessage | null;
  onCancelReply: () => void;
  onNotice: (message: string) => void;
  onTyping?: () => void;
  /** Opens the sticker / GIF / emoji picker sheet. */
  onOpenStickers: () => void;
  /** Opened from /direct/t/:id/voice/record: start recording on mount. */
  autoRecord?: boolean;
}) {
  const theme = useTheme();
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [locked, setLocked] = useState(false);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>(Array(BAR_COUNT).fill(4));
  const [permissionDenied, setPermissionDenied] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);
  const cancelRef = useRef(false);
  const lockedRef = useRef(false);
  const pausedRef = useRef(false);
  const startedOnce = useRef(false);
  const inputRef = useRef<TextInput>(null);
  const slide = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;

  const canSend = value.trim().length > 0;

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    []
  );

  const startRecording = async () => {
    if (recording) return;
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setPermissionDenied(true);
        onNotice('Allow the microphone to record a voice message.');
        return;
      }
      setPermissionDenied(false);
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      cancelRef.current = false;
      lockedRef.current = false;
      pausedRef.current = false;
      startedAt.current = Date.now();
      await recorder.record();
      setSeconds(0);
      setLocked(false);
      setPaused(false);
      setRecording(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      timer.current = setInterval(() => {
        if (pausedRef.current) return;
        const elapsed = Date.now() - startedAt.current;
        setSeconds(Math.floor(elapsed / 1000));
        // A fresh set of levels: tall in the middle, short at the ends.
        setLevels((current) =>
          current.map((height, index) => {
            const shape = 6 + Math.sin(((index + 1) / BAR_COUNT) * Math.PI) * 10;
            return Math.max(4, Math.min(24, shape + Math.random() * 10 - 4));
          })
        );
        if (elapsed >= MAX_VOICE_MS) {
          void finish(true);
        }
      }, 220);
    } catch {
      onNotice('Could not start the microphone.');
    }
  };

  const stopTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };

  const finish = async (send: boolean) => {
    stopTimer();
    const elapsed = Date.now() - startedAt.current;
    setRecording(false);
    setLocked(false);
    lockedRef.current = false;
    setPaused(false);
    pausedRef.current = false;
    slide.setValue({ x: 0, y: 0 });
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!send || cancelRef.current) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        if (cancelRef.current) onNotice('Cancelled');
        return;
      }
      // Shorter than a second is a mistake, not a message.
      if (elapsed < MIN_VOICE_MS) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        onNotice('Hold to record longer');
        return;
      }
      if (uri) onSendVoice(uri, Math.min(elapsed, MAX_VOICE_MS));
    } catch {
      onNotice('Could not save the voice message.');
    }
  };

  const cancelRecording = async () => {
    cancelRef.current = true;
    await finish(false);
  };

  const togglePause = async () => {
    if (!recording) return;
    if (pausedRef.current) {
      pausedRef.current = false;
      setPaused(false);
      // The recorder cannot resume, so the remaining time is added back.
      startedAt.current = Date.now() - seconds * 1000;
      try {
        await recorder.record();
      } catch {
        onNotice('Could not continue recording.');
      }
    } else {
      pausedRef.current = true;
      setPaused(true);
      try {
        recorder.pause();
      } catch {
        // Some platforms pause by stopping; the timer still holds the length.
      }
    }
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (_, gesture) => {
        if (!recording || lockedRef.current) return;
        slide.setValue({
          x: Math.min(0, gesture.dx),
          y: Math.min(0, gesture.dy),
        });
        if (gesture.dy < -50) {
          lockedRef.current = true;
          setLocked(true);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
          slide.setValue({ x: 0, y: 0 });
        }
      },
      onPanResponderRelease: (_, gesture) => {
        if (!recording) return;
        if (!lockedRef.current) {
          if (gesture.dx < -90) {
            void cancelRecording();
          } else if (!lockedRef.current) {
            void finish(true);
          }
        }
        slide.setValue({ x: 0, y: 0 });
      },
    })
  ).current;

  // /direct/t/:id/voice/record starts the recording as soon as the chat opens.
  useEffect(() => {
    if (!autoRecord || startedOnce.current) return;
    startedOnce.current = true;
    void startRecording();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRecord]);

  if (recording) {
    return (
      <View style={[styles.wrap, { backgroundColor: theme.background }]}>
        <View
          style={[styles.recordBar, { backgroundColor: '#FFF0F0', borderColor: theme.border }]}
          {...pan.panHandlers}>
          <Animated.View style={{ transform: slide.getTranslateTransform() }}>
            <View style={styles.recordRow}>
              <View style={[styles.redDot, { backgroundColor: '#FF3040' }]} />
              <Text style={[styles.timer, { color: theme.text }]}>{voiceClock(seconds * 1000)}</Text>
              <View style={styles.recordWave}>
                {levels.map((height, index) => (
                  <View
                    key={index}
                    style={{
                      width: 2.5,
                      height: locked && paused ? 4 : height,
                      borderRadius: 2,
                      backgroundColor: paused ? '#B0B0B0' : '#FF3040',
                      opacity: 0.85,
                    }}
                  />
                ))}
              </View>
              {locked ? (
                <Text style={[styles.lockLabel, { color: theme.textMuted }]}>
                  {paused ? 'Paused' : 'Locked'}
                </Text>
              ) : (
                <Text style={[styles.slideHint, { color: theme.textMuted }]}>
                  ‹ Slide to cancel
                </Text>
              )}
              <Ionicons
                name={locked ? 'lock-closed' : 'lock-open-outline'}
                size={16}
                color={locked ? '#FF3040' : theme.textMuted}
              />
            </View>
          </Animated.View>
        </View>

        {locked ? (
          <View style={styles.lockedRow}>
            <Pressable
              onPress={() => void togglePause()}
              style={[styles.recordAction, { backgroundColor: theme.dmInput }]}
              accessibilityRole="button"
              accessibilityLabel={paused ? 'Resume recording' : 'Pause recording'}>
              <Ionicons name={paused ? 'play' : 'pause'} size={18} color={theme.text} />
            </Pressable>
            <Pressable
              onPress={() => void cancelRecording()}
              style={[styles.recordAction, { backgroundColor: theme.dmInput }]}
              accessibilityRole="button"
              accessibilityLabel="Cancel recording">
              <Ionicons name="trash-outline" size={18} color={theme.danger} />
            </Pressable>
            <Text style={[styles.lockedHint, { color: theme.textMuted }]}>
              Recording locked. Send when you are ready.
            </Text>
            <Pressable
              onPress={() => void finish(true)}
              style={[styles.sendButton, { backgroundColor: theme.dmOwnBubble }]}
              accessibilityRole="button"
              accessibilityLabel="Send voice message">
              <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
        ) : null}

        {permissionDenied ? (
          <Pressable onPress={() => Linking.openSettings()} style={styles.permissionRow} accessibilityRole="button">
            <Text style={[styles.permissionText, { color: theme.accent }]}>Open Settings to allow the microphone</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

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

      <View style={styles.row}>
        <Pressable
          onPress={onPickCamera}
          onLongPress={onAttach}
          delayLongPress={400}
          style={[styles.sideButton, { backgroundColor: theme.dmInput }]}
          accessibilityRole="button"
          accessibilityHint="Hold for gallery, GIF, sticker and location"
          accessibilityLabel="Open camera">
          <Ionicons name="camera-outline" size={24} color={theme.text} />
        </Pressable>

        <View style={[styles.pill, { backgroundColor: theme.dmInput }]}>
          <Pressable
            onPress={() => setEmojiOpen((open) => !open)}
            style={styles.pillIcon}
            accessibilityRole="button"
            accessibilityLabel="Emoji">
            <Ionicons name={emojiOpen ? 'happy' : 'happy-outline'} size={23} color={theme.text} />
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
              style={[styles.sendCircle, { backgroundColor: theme.dmOwnBubble }]}
              accessibilityRole="button"
              accessibilityLabel="Send message">
              <Ionicons name="arrow-up" size={19} color="#FFFFFF" />
            </Pressable>
          ) : (
            <>
              <Pressable
                onPress={onOpenStickers}
                onLongPress={onAttach}
                delayLongPress={400}
                style={styles.pillIcon}
                accessibilityRole="button"
                accessibilityHint="Hold for gallery, GIF, sticker and location"
                accessibilityLabel="Open stickers and GIFs">
                <Ionicons name="happy-outline" size={22} color={theme.text} />
              </Pressable>
              {/* Hold to record, release to send. */}
              <Pressable
                onPressIn={() => void startRecording()}
                onPressOut={() => {
                  if (recording) void finish(true);
                }}
                style={styles.pillIcon}
                accessibilityRole="button"
                accessibilityLabel="Hold to record a voice message">
                <Ionicons name="mic-outline" size={23} color={theme.text} />
              </Pressable>
              <Pressable
                onPress={onQuickHeart}
                style={styles.pillIcon}
                accessibilityRole="button"
                accessibilityLabel="Send a heart">
                <Ionicons name="heart-outline" size={23} color={theme.text} />
              </Pressable>
            </>
          )}
        </View>
      </View>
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
    borderRadius: 30,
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
  sendCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2,
    marginBottom: 3,
  },
  /* Recording */
  recordBar: {
    minHeight: 56,
    marginHorizontal: 8,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  redDot: { width: 10, height: 10, borderRadius: 5 },
  timer: { fontSize: 16, fontWeight: '700', minWidth: 44 },
  recordWave: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2, height: 24, overflow: 'hidden' },
  slideHint: { fontSize: 11 },
  lockLabel: { fontSize: 11, fontWeight: '700' },
  lockedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingTop: 8 },
  recordAction: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  lockedHint: { flex: 1, fontSize: 12 },
  sendButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  permissionRow: { paddingHorizontal: 16, paddingTop: 8 },
  permissionText: { fontSize: 12, fontWeight: '600' },
});
