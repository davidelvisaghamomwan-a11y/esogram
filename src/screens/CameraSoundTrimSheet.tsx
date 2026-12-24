import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TrimSlider } from '@/components/TrimSlider';
import { Sheet } from '@/components/ui/Sheet';
import { useTheme } from '@/lib/theme';

type Props = {
  title: string;
  previewUrl?: string;
  trackDuration: number;
  initialStart: number;
  initialDuration: number;
  onClose: () => void;
  onDone: (trimStart: number, trimDuration: number) => void;
};

function timeLabel(value: number): string {
  const seconds = Math.max(0, Math.floor(value));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export default function CameraSoundTrimSheet({
  title, previewUrl, trackDuration, initialStart, initialDuration, onClose, onDone,
}: Props) {
  const theme = useTheme();
  const total = Math.max(0.5, Number.isFinite(trackDuration) ? trackDuration : 0.5);
  const windowLength = Math.min(15, total);
  const [start, setStart] = useState(Math.max(0, Math.min(initialStart, total - windowLength)));
  const [end, setEnd] = useState(Math.min(total, Math.max(initialStart + 0.5, initialStart + Math.min(15, initialDuration))));
  const [progress, setProgress] = useState(0);
  const [previewUnavailable, setPreviewUnavailable] = useState(!previewUrl);
  const soundRef = useRef<Audio.Sound | null>(null);
  const rangeRef = useRef({ start, end });
  rangeRef.current = { start, end };

  useEffect(() => {
    if (!previewUrl) return;
    let alive = true;
    let sound: Audio.Sound | null = null;
    void Audio.Sound.createAsync(
      { uri: previewUrl },
      { shouldPlay: true, positionMillis: Math.round(start * 1000), progressUpdateIntervalMillis: 100 },
      (status) => {
        if (!alive || !status.isLoaded) return;
        const range = rangeRef.current;
        setProgress(Math.max(0, Math.min(1, (status.positionMillis / 1000 - range.start) / Math.max(0.1, range.end - range.start))));
        if (status.positionMillis >= range.end * 1000 - 80) {
          void sound?.setPositionAsync(Math.round(range.start * 1000)).then(() => sound?.playAsync()).catch(() => {});
        }
      },
    ).then(({ sound: created }) => {
      if (!alive) { void created.unloadAsync(); return; }
      sound = created;
      soundRef.current = created;
      setPreviewUnavailable(false);
    }).catch(() => setPreviewUnavailable(true));
    return () => {
      alive = false;
      soundRef.current = null;
      if (sound) void sound.unloadAsync().catch(() => {});
    };
  }, [previewUrl]);

  const changeRange = (nextStart: number, nextEnd: number) => {
    const safeStart = Math.max(0, Math.min(nextStart, total - 0.5));
    const safeEnd = Math.max(safeStart + 0.5, Math.min(total, nextEnd, safeStart + 15));
    setStart(safeStart);
    setEnd(safeEnd);
    setProgress(0);
    const sound = soundRef.current;
    if (sound) void sound.setPositionAsync(Math.round(safeStart * 1000)).then(() => sound.playAsync()).catch(() => {});
  };

  return (
    <Sheet visible onClose={onClose} title="Trim sound" tall>
      <View style={styles.content}>
        <Text style={[styles.trackTitle, { color: theme.text }]} numberOfLines={1}>{title}</Text>
        <View style={styles.previewRow}>
          <Ionicons name="repeat" size={17} color={theme.textMuted} />
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>
            Preview loops the selected section (up to 15 seconds)
          </Text>
        </View>
        <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
          <View style={[styles.progressFill, { backgroundColor: theme.accent, width: `${progress * 100}%` }]} />
        </View>
        <View style={styles.timeRow}>
          <Text style={[styles.time, { color: theme.text }]}>{timeLabel(start)}</Text>
          <Text style={[styles.time, { color: theme.textMuted }]}>{timeLabel(end - start)} selected</Text>
          <Text style={[styles.time, { color: theme.text }]}>{timeLabel(total)}</Text>
        </View>
        <TrimSlider
          duration={total}
          start={start}
          end={end}
          tokens={{ text: theme.text, muted: theme.textMuted }}
          onChange={changeRange}
          height={54}
        />
        <Text style={[styles.waveformNote, { color: theme.textMuted }]}>
          {previewUnavailable
            ? 'Live preview is unavailable for this track. No waveform data is provided, so waveform bars are not displayed.'
            : 'Waveform data is not provided for this track. The progress line shows live preview position.'}
        </Text>
        <View style={styles.actions}>
          <Pressable onPress={onClose} style={[styles.action, { borderColor: theme.border }]}>
            <Text style={[styles.actionText, { color: theme.text }]}>Cancel</Text>
          </Pressable>
          <Pressable onPress={() => onDone(start, Math.max(0.5, end - start))}
            style={[styles.action, styles.done, { backgroundColor: theme.accent }]}>
            <Text style={[styles.actionText, { color: theme.onAccent ?? '#FFFFFF' }]}>Done</Text>
          </Pressable>
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16, paddingBottom: 16 },
  trackTitle: { fontSize: 16, fontWeight: '800' },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  progressTrack: { height: 4, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: 4, borderRadius: 3 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  time: { fontSize: 12, fontWeight: '700' },
  waveformNote: { fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  action: { flex: 1, minHeight: 46, borderWidth: 1, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  done: { borderWidth: 0 },
  actionText: { fontSize: 14, fontWeight: '800' },
});
