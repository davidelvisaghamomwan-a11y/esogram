import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import type { StickerOverlay } from '@/src/types/create';

const MIN_STICKER_SECONDS = 0.5;
const SPAN_STEP = 0.1;
function roundSpan(value: number) { return Math.round(value * 10) / 10; }
function formatSeconds(value: number) {
  const safe = Math.max(0, value);
  const minutes = Math.floor(safe / 60);
  const seconds = safe - minutes * 60;
  return `${minutes}:${seconds.toFixed(1).padStart(4, '0')}`;
}

/** Dark bottom sheet for choosing when a sticker appears on the timeline. */
export function StickerDurationSheet({ item, totalDuration, onUpdate, onClose }: {
  item: StickerOverlay;
  totalDuration: number;
  onUpdate: (patch: { start?: number; end?: number }) => void;
  onClose: () => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const total = Math.max(MIN_STICKER_SECONDS, totalDuration);
  const end = Math.min(total, Math.max(MIN_STICKER_SECONDS, Math.min(total, item.end)));
  const start = Math.min(Math.max(0, item.start), Math.max(0, end - MIN_STICKER_SECONDS));
  const startMax = Math.max(0, end - MIN_STICKER_SECONDS);
  const endMin = Math.min(total, start + MIN_STICKER_SECONDS);
  const startPercent = total > 0 ? (start / total) * 100 : 0;
  const endPercent = total > 0 ? (end / total) * 100 : 0;
  const changeStart = (raw: number) => {
    const next = roundSpan(Math.min(startMax, Math.max(0, raw)));
    onUpdate({ start: next, end: Math.max(end, next + MIN_STICKER_SECONDS) });
  };
  const changeEnd = (raw: number) => {
    const next = roundSpan(Math.min(total, Math.max(endMin, raw)));
    onUpdate({ start: Math.min(start, next - MIN_STICKER_SECONDS), end: next });
  };
  return (
    <View style={styles.backdrop} pointerEvents="box-none">
      <Pressable style={styles.dismiss} accessibilityRole="button" accessibilityLabel="Close sticker duration" onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: Math.max(bottom, 12) + 12 }]}>
        <View pointerEvents="none" style={styles.handle} />
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close sticker duration" onPress={onClose} style={styles.iconButton}>
            <Ionicons name="chevron-down" size={22} color="#FFFFFF" />
          </Pressable>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>Sticker duration</Text>
            <Text style={styles.subtitle}>Choose when your sticker appears</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Done choosing sticker duration" onPress={onClose} style={styles.doneButton}>
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </View>

        <View style={styles.timelineCard}>
          <View style={styles.timelineTrack}>
            <View style={[styles.timelineRange, { left: `${startPercent}%`, width: `${Math.max(1.5, endPercent - startPercent)}%` }]}>
              <View style={styles.timelineHandleLeft} />
              <View style={styles.timelineHandleRight} />
            </View>
          </View>
          <View style={styles.timelineLabels}>
            <Text style={styles.timelineLabel}>0:00.0</Text>
            <Text style={styles.timelineRangeLabel}>{roundSpan(Math.max(0, end - start)).toFixed(1)}s on screen</Text>
            <Text style={styles.timelineLabel}>{formatSeconds(total)}</Text>
          </View>
        </View>

        <View style={styles.sliderGroup}>
          <View style={styles.sliderHeader}>
            <View style={styles.sliderLabelRow}>
              <View style={[styles.dot, styles.startDot]} />
              <Text style={styles.sliderLabel}>Start</Text>
            </View>
            <Text style={styles.sliderValue}>{formatSeconds(start)}</Text>
          </View>
          <CustomSlider
            label="Sticker start time"
            value={start}
            min={0}
            max={Math.max(SPAN_STEP, startMax)}
            step={SPAN_STEP}
            fillColor="#FFFFFF"
            trackColor="rgba(255,255,255,0.22)"
            thumbColor="#FFFFFF"
            onChange={changeStart}
            onChangeEnd={changeStart}
          />
        </View>

        <View style={styles.sliderGroup}>
          <View style={styles.sliderHeader}>
            <View style={styles.sliderLabelRow}>
              <View style={[styles.dot, styles.endDot]} />
              <Text style={styles.sliderLabel}>End</Text>
            </View>
            <Text style={styles.sliderValue}>{formatSeconds(end)}</Text>
          </View>
          <CustomSlider
            label="Sticker end time"
            value={end}
            min={Math.min(endMin, total)}
            max={total}
            step={SPAN_STEP}
            fillColor="#FFFFFF"
            trackColor="rgba(255,255,255,0.22)"
            thumbColor="#FFFFFF"
            onChange={changeEnd}
            onChangeEnd={changeEnd}
          />
        </View>

        <Text style={styles.note}>
          Sticker stays on screen from {formatSeconds(start)} to {formatSeconds(end)} ({roundSpan(Math.max(0, end - start)).toFixed(1)}s). The preview updates as you drag.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, zIndex: 16, justifyContent: 'flex-end' },
  dismiss: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.46)' },
  sheet: {
    backgroundColor: 'rgba(16,16,17,0.97)', borderTopLeftRadius: 26, borderTopRightRadius: 26,
    paddingTop: 8, paddingHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.12)', gap: 14,
  },
  handle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.32)' },
  header: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: -4 },
  iconButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  heading: { flex: 1, gap: 1 },
  title: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  subtitle: { color: 'rgba(255,255,255,0.62)', fontSize: 12 },
  doneButton: { minHeight: 40, minWidth: 54, paddingHorizontal: 10, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  doneText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  timelineCard: { backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 16, paddingHorizontal: 14, paddingTop: 18, paddingBottom: 10, gap: 10 },
  timelineTrack: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.16)', overflow: 'visible' },
  timelineRange: { position: 'absolute', top: 0, bottom: 0, borderRadius: 4, backgroundColor: '#FE2C55' },
  timelineHandleLeft: { position: 'absolute', left: -3, top: -5, width: 6, height: 18, borderRadius: 3, backgroundColor: '#FFFFFF' },
  timelineHandleRight: { position: 'absolute', right: -3, top: -5, width: 6, height: 18, borderRadius: 3, backgroundColor: '#FFFFFF' },
  timelineLabels: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  timelineLabel: { color: 'rgba(255,255,255,0.55)', fontSize: 11, fontVariant: ['tabular-nums'] },
  timelineRangeLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  sliderGroup: { gap: 2 },
  sliderHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  sliderLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  startDot: { backgroundColor: '#FFFFFF' },
  endDot: { backgroundColor: '#FE2C55' },
  sliderLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  sliderValue: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  note: { color: 'rgba(255,255,255,0.62)', fontSize: 12, lineHeight: 18 },
});
