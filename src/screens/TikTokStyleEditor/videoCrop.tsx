import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome } from '@/lib/theme';
import type { VideoSize } from '@/lib/media/editorTimeline';

export type CropRatioId = 'freeform' | VideoSize;

const CROP_RATIOS: { id: CropRatioId; label: string; value: number }[] = [
  { id: 'freeform', label: 'Freeform', value: 4 / 3 },
  { id: '9:16', label: '9:16', value: 9 / 16 },
  { id: '16:9', label: '16:9', value: 16 / 9 },
  { id: '1:1', label: '1:1', value: 1 },
  { id: '3:4', label: '3:4', value: 3 / 4 },
  { id: '4:3', label: '4:3', value: 4 / 3 },
];

const PAD = (value: number) => String(Math.max(0, Math.floor(value))).padStart(2, '0');
function clock(seconds: number) {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  return `${PAD(safe / 60)}:${PAD(safe % 60)}`;
}

function CropRatioIcon({ id, active }: { id: CropRatioId; active: boolean }) {
  const color = active ? chrome.actionBlue : chrome.text;
  if (id === 'freeform') {
    return (
      <View style={[styles.iconFreeform, { borderColor: color }]}>
        <View style={[styles.iconFreeformInner, { borderColor: color }]} />
      </View>
    );
  }
  const option = CROP_RATIOS.find((item) => item.id === id);
  const ratio = option?.value ?? 1;
  const box = 26;
  const width = Math.max(10, Math.round(ratio >= 1 ? box : box * ratio));
  const height = Math.max(10, Math.round(ratio >= 1 ? box / ratio : box));
  return <View style={[styles.iconFrame, { width, height, borderColor: color }]} />;
}

function Filmstrip({ thumbnailUri, progress }: { thumbnailUri?: string; progress: number }) {
  const frames = Array.from({ length: 12 }, (_, index) => index);
  return (
    <View style={styles.filmstrip}>
      {frames.map((index) => (
        <View key={index} style={styles.filmstripFrame}>
          {thumbnailUri ? (
            <Image source={{ uri: thumbnailUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <Ionicons name="videocam-outline" size={14} color={chrome.panelMuted} />
          )}
        </View>
      ))}
      <View pointerEvents="none" style={[styles.filmPlayhead, { left: `${Math.max(0, Math.min(1, progress)) * 100}%` }]} />
    </View>
  );
}

export function VideoCropScreen({
  visible,
  thumbnailUri,
  value,
  currentTime,
  duration,
  playing,
  onPlay,
  onCancel,
  onSave,
}: {
  visible: boolean;
  thumbnailUri?: string;
  value: VideoSize;
  currentTime: number;
  duration: number;
  playing?: boolean;
  onPlay?: () => void;
  onCancel: () => void;
  onSave: (ratio: CropRatioId) => void;
}) {
  const insets = useSafeAreaInsets();
  const supported = CROP_RATIOS.some((item) => item.id === value);
  const [ratio, setRatio] = useState<CropRatioId>(supported ? value : 'freeform');
  const [area, setArea] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (visible) setRatio(CROP_RATIOS.some((item) => item.id === value) ? value : 'freeform');
  }, [visible, value]);
  const active = CROP_RATIOS.find((item) => item.id === ratio) ?? CROP_RATIOS[0];
  const progress = duration > 0 ? currentTime / duration : 0;
  const boxWidth = area.width > 0 && area.height > 0
    ? Math.min(area.width, area.height * active.value)
    : undefined;
  const boxHeight = boxWidth && active.value > 0 ? boxWidth / active.value : undefined;
  const frameLeft = boxWidth ? (area.width - boxWidth) / 2 : 0;
  const frameTop = boxHeight ? (area.height - boxHeight) / 2 : 0;

  return (
    <Modal visible={visible} statusBarTranslucent animationType="fade" onRequestClose={onCancel}>
      <View style={[styles.screen, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        <View
          style={styles.previewArea}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            setArea({ width, height });
          }}>
          {thumbnailUri ? (
            <Image source={{ uri: thumbnailUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <View style={[StyleSheet.absoluteFill, styles.previewFallback]}>
              <Ionicons name="videocam-outline" size={32} color={chrome.panelMuted} />
            </View>
          )}
          {boxWidth && boxHeight ? (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <View style={[styles.dim, { left: 0, right: 0, top: 0, height: Math.max(0, frameTop) }]} />
              <View style={[styles.dim, { left: 0, right: 0, top: frameTop + boxHeight, bottom: 0 }]} />
              <View style={[styles.dim, { left: 0, top: frameTop, width: Math.max(0, frameLeft), height: boxHeight }]} />
              <View style={[styles.dim, { left: frameLeft + boxWidth, right: 0, top: frameTop, height: boxHeight }]} />
            </View>
          ) : null}
          <View pointerEvents="none" style={[styles.gridFrame, boxWidth && boxHeight ? { width: boxWidth, height: boxHeight } : null]}>
            <View style={[styles.gridLineV, { left: '33.333%' }]} />
            <View style={[styles.gridLineV, { left: '66.666%' }]} />
            <View style={[styles.gridLineH, { top: '33.333%' }]} />
            <View style={[styles.gridLineH, { top: '66.666%' }]} />
          </View>
        </View>

        <View style={styles.transport}>
          <Text style={styles.time}>{clock(currentTime)} / {clock(duration)}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Pause' : 'Play'}
            onPress={onPlay}
            style={styles.playButton}>
            <Ionicons name={playing ? 'pause' : 'play'} size={22} color={chrome.text} />
          </Pressable>
          <View style={styles.transportSpacer} />
        </View>

        <Filmstrip thumbnailUri={thumbnailUri} progress={progress} />

        <View style={styles.ratioRow}>
          {CROP_RATIOS.map((item) => {
            const selected = item.id === ratio;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`Crop ratio ${item.label}`}
                accessibilityState={{ selected }}
                onPress={() => setRatio(item.id)}
                style={styles.ratioOption}>
                <View style={styles.ratioIconSlot}>
                  <CropRatioIcon id={item.id} active={selected} />
                </View>
                <Text style={[styles.ratioLabel, selected && styles.ratioLabelSelected]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cancel crop" onPress={onCancel} style={styles.actionButton}>
            <Text style={styles.actionText}>Cancel</Text>
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>Crop</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Save crop" onPress={() => onSave(ratio)} style={[styles.actionButton, styles.actionRight]}>
            <Text style={styles.actionText}>Save</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: chrome.canvas },
  previewArea: { flex: 1, overflow: 'hidden', backgroundColor: chrome.canvas, justifyContent: 'center' },
  previewFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: chrome.surface },
  dim: { position: 'absolute', backgroundColor: chrome.iconShadow },
  gridFrame: { alignSelf: 'center', borderWidth: 2, borderColor: chrome.text },
  gridLineV: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: chrome.text, opacity: 0.55 },
  gridLineH: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: chrome.text, opacity: 0.55 },
  transport: { height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
  time: { width: 128, color: chrome.panelMuted, fontSize: 11, fontVariant: ['tabular-nums'] },
  playButton: { width: TOUCH_TARGET, height: TOUCH_TARGET, marginLeft: 'auto', marginRight: 'auto', alignItems: 'center', justifyContent: 'center' },
  transportSpacer: { width: 128 },
  filmstrip: { height: 38, flexDirection: 'row', marginHorizontal: 12, borderRadius: 3, overflow: 'hidden', backgroundColor: chrome.panel },
  filmstripFrame: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: chrome.canvas },
  filmPlayhead: { position: 'absolute', top: 0, bottom: 0, width: 3, marginLeft: -1.5, borderRadius: 2, backgroundColor: chrome.text },
  ratioRow: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 8, paddingTop: 16, paddingBottom: 4 },
  ratioOption: { flex: 1, minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET, alignItems: 'center', justifyContent: 'flex-start', gap: 6, paddingVertical: 4 },
  ratioIconSlot: { height: 32, alignItems: 'center', justifyContent: 'center' },
  iconFrame: { borderWidth: 2, borderRadius: 3 },
  iconFreeform: { width: 24, height: 28, borderWidth: 2, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  iconFreeformInner: { width: 12, height: 16, borderWidth: 2, borderRadius: 3 },
  ratioLabel: { color: chrome.text, fontSize: 11, fontWeight: '500' },
  ratioLabelSelected: { color: chrome.actionBlue, fontWeight: '700' },
  actions: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  actionButton: { minWidth: 96, minHeight: TOUCH_TARGET, justifyContent: 'center', paddingHorizontal: 16 },
  actionRight: { alignItems: 'flex-end' },
  actionText: { color: chrome.text, fontSize: 14, fontWeight: '500' },
  title: { color: chrome.text, fontSize: 15, fontWeight: '700' },
});
