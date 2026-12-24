import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TrimSlider } from '@/components/TrimSlider';
import { Sheet } from '@/components/ui/Sheet';
import { fetchAudiusWaveformPeaks } from '@/lib/audius';
import { useTheme } from '@/lib/theme';

type Props = {
  title: string;
  previewUrl?: string;
  trackId?: string;
  trackDuration: number;
  initialStart: number;
  onClose: () => void;
  onDone: (trimStart: number, trimDuration: number) => void;
};

function timeLabel(value: number): string {
  const seconds = Math.max(0, Math.floor(value));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

const BAR_WIDTH = 3;
const BAR_GAP = 2;
const BAR_STEP = BAR_WIDTH + BAR_GAP;
const SKELETON_BARS = 56;

export default function CameraSoundTrimSheet({
  title, previewUrl, trackId, trackDuration, initialStart, onClose, onDone,
}: Props) {
  const theme = useTheme();
  const total = Math.max(0.5, Number.isFinite(trackDuration) ? trackDuration : 0.5);
  const windowLength = Math.min(15, total);
  const maxStart = Math.max(0, total - windowLength);
  const initialStartSafe = Math.max(0, Math.min(initialStart, maxStart));
  const [start, setStart] = useState(initialStartSafe);
  const [end, setEnd] = useState(Math.min(total, initialStartSafe + windowLength));
  const [progress, setProgress] = useState(0);
  const [previewUnavailable, setPreviewUnavailable] = useState(!previewUrl);
  const [waveformLoading, setWaveformLoading] = useState(Boolean(trackId));
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [waveformFailed, setWaveformFailed] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(0);
  const soundRef = useRef<Audio.Sound | null>(null);
  const rangeRef = useRef({ start, end });
  const startRef = useRef(start);
  const scrollRef = useRef<ScrollView>(null);
  const didInitialScrollRef = useRef(false);
  rangeRef.current = { start, end };
  startRef.current = start;

  useEffect(() => {
    let alive = true;
    if (!trackId) {
      setWaveformLoading(false);
      setWaveformFailed(true);
      return;
    }
    setWaveformLoading(true);
    setWaveformFailed(false);
    void fetchAudiusWaveformPeaks(trackId)
      .then((peaks) => {
        if (!alive) return;
        setWaveformPeaks(peaks);
        setWaveformFailed(peaks.length === 0);
      })
      .catch(() => {
        if (alive) {
          setWaveformPeaks([]);
          setWaveformFailed(true);
        }
      })
      .finally(() => { if (alive) setWaveformLoading(false); });
    return () => { alive = false; };
  }, [trackId]);

  useEffect(() => {
    if (!previewUrl) return;
    let alive = true;
    let sound: Audio.Sound | null = null;
    void Audio.Sound.createAsync(
      { uri: previewUrl },
      { shouldPlay: true, positionMillis: Math.round(initialStartSafe * 1000), progressUpdateIntervalMillis: 100 },
      (status) => {
        if (!alive || !status.isLoaded) return;
        const range = rangeRef.current;
        const duration = Math.max(0.1, range.end - range.start);
        setProgress(Math.max(0, Math.min(1, (status.positionMillis / 1000 - range.start) / duration)));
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
  }, [previewUrl, initialStartSafe]);

  const seekPreviewToStart = (nextStart: number) => {
    const sound = soundRef.current;
    if (sound) {
      void sound.setPositionAsync(Math.round(nextStart * 1000))
        .then(() => sound.playAsync())
        .catch(() => {});
    }
  };

  const updateStart = (nextValue: number) => {
    const safeStart = Math.max(0, Math.min(nextValue, maxStart));
    const safeEnd = Math.min(total, safeStart + windowLength);
    setStart(safeStart);
    setEnd(safeEnd);
    rangeRef.current = { start: safeStart, end: safeEnd };
    startRef.current = safeStart;
    setProgress(0);
  };

  const changeFallbackRange = (nextStart: number) => {
    updateStart(nextStart);
    seekPreviewToStart(Math.max(0, Math.min(nextStart, maxStart)));
  };

  const waveContentWidth = waveformPeaks.length * BAR_STEP;
  const trailingSpace = Math.max(0, viewportWidth - (windowLength / total) * waveContentWidth);
  const waveScrollMax = Math.max(0, waveContentWidth * (1 - windowLength / total));
  const scrollToStart = (value: number) => {
    if (!waveContentWidth) return;
    const offset = Math.max(0, Math.min(waveScrollMax, (value / total) * waveContentWidth));
    scrollRef.current?.scrollTo({ x: offset, animated: false });
  };

  useEffect(() => {
    if (!waveformPeaks.length || !viewportWidth || didInitialScrollRef.current) return;
    const frame = requestAnimationFrame(() => {
      scrollToStart(initialStartSafe);
      didInitialScrollRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [waveformPeaks.length, viewportWidth, initialStartSafe, waveContentWidth]);

  const onWaveformScroll = (event: { nativeEvent: { contentOffset: { x: number } } }) => {
    if (!waveContentWidth) return;
    const offset = Math.max(0, Math.min(waveScrollMax, event.nativeEvent.contentOffset.x));
    updateStart((offset / waveContentWidth) * total);
  };

  const settleWaveformDrag = () => {
    seekPreviewToStart(startRef.current);
    void Haptics.selectionAsync().catch(() => {});
  };

  const handleDone = () => onDone(Number(start.toFixed(2)), Number(windowLength.toFixed(2)));

  return (
    <Sheet visible onClose={onClose} tall closable={false}>
      <View style={styles.content}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cancel trim">
            <Text style={[styles.headerAction, { color: theme.text }]}>Cancel</Text>
          </Pressable>
          <View style={styles.headerClock}><Text style={[styles.headerTime, { color: theme.text }]}>{timeLabel(start)} / {timeLabel(total)}</Text></View>
          <Pressable onPress={handleDone} hitSlop={10} accessibilityRole="button" accessibilityLabel="Done trimming">
            <Text style={[styles.headerAction, { color: theme.accent }]}>Done</Text>
          </Pressable>
        </View>

        <Text style={[styles.trackTitle, { color: theme.text }]} numberOfLines={1}>{title}</Text>
        <View style={styles.previewRow}>
          <Ionicons name="repeat" size={16} color={theme.textMuted} />
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>Preview loops the selected section</Text>
          {previewUnavailable ? <Text style={{ color: theme.textMuted, fontSize: 11 }}> · preview unavailable</Text> : null}
        </View>

        <View
          style={[styles.waveformViewport, { backgroundColor: theme.surfaceAlt }]}
          onLayout={(event) => setViewportWidth(event.nativeEvent.layout.width)}>
          {waveformPeaks.length ? (
            <ScrollView
              ref={scrollRef}
              horizontal
              nestedScrollEnabled
              bounces={false}
              showsHorizontalScrollIndicator={false}
              scrollEventThrottle={16}
              onScroll={onWaveformScroll}
              onScrollEndDrag={settleWaveformDrag}
              onMomentumScrollEnd={() => seekPreviewToStart(startRef.current)}
              contentContainerStyle={[styles.waveformContent, { width: waveContentWidth + trailingSpace }]}
            >
              {waveformPeaks.map((peak, index) => {
                const selectedFrom = (start / total) * waveformPeaks.length;
                const selectedTo = (end / total) * waveformPeaks.length;
                const selected = index >= selectedFrom && index < selectedTo;
                const height = Math.max(4, Math.min(48, 4 + Math.max(0, Math.min(1, peak)) * 44));
                return (
                  <View
                    key={index}
                    style={{
                      width: BAR_WIDTH,
                      height,
                      marginRight: BAR_GAP,
                      borderRadius: 2,
                      backgroundColor: selected ? '#FF3158' : '#A7A7B0',
                    }}
                  />
                );
              })}
            </ScrollView>
          ) : (
            <View style={styles.skeletonTrack}>
              {Array.from({ length: SKELETON_BARS }, (_, index) => (
                <View
                  key={index}
                  style={{
                    width: BAR_WIDTH,
                    height: 12,
                    marginRight: BAR_GAP,
                    borderRadius: 2,
                    backgroundColor: theme.borderStrong,
                    opacity: 0.7,
                  }}
                />
              ))}
            </View>
          )}
          {waveformLoading ? (
            <View pointerEvents="none" style={styles.loadingOverlay}>
              <ActivityIndicator size="small" color={theme.accent} />
            </View>
          ) : null}
        </View>

        <Text style={[styles.selectedLabel, { color: theme.text }]}>
          {Math.round(windowLength)}s selected
        </Text>

        {waveformPeaks.length ? null : (
          <>
            <TrimSlider
              duration={total}
              start={start}
              end={end}
              tokens={{ text: theme.text, muted: theme.textMuted }}
              onChange={(nextStart) => changeFallbackRange(nextStart)}
              fixedWindow={windowLength}
              height={54}
            />
            {waveformFailed && !waveformLoading ? (
              <Text style={[styles.waveformNote, { color: theme.textMuted }]}>
                Waveform unavailable for this track. Use the trim slider above.
              </Text>
            ) : null}
          </>
        )}

        <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
          <View style={[styles.progressFill, { backgroundColor: '#FF3158', width: `${progress * 100}%` }]} />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16, paddingBottom: 20 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  headerAction: { fontSize: 15, fontWeight: '700' },
  headerClock: { flex: 2, alignItems: 'center' },
  headerTime: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'], textAlign: 'center' },
  trackTitle: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  previewRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  waveformViewport: { width: '100%', height: 64, overflow: 'hidden', borderRadius: 10, justifyContent: 'center' },
  waveformContent: { flexDirection: 'row', alignItems: 'center', minHeight: 64 },
  skeletonTrack: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '100%', height: 64 },
  loadingOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.12)' },
  selectedLabel: { textAlign: 'center', fontSize: 13, fontWeight: '800', marginTop: -7 },
  waveformNote: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
  progressTrack: { height: 3, borderRadius: 2, overflow: 'hidden' },
  progressFill: { height: 3, borderRadius: 2 },
});
