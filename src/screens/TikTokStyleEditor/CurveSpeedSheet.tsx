import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { TOUCH_TARGET } from '@/lib/layout';
import type { SpeedCurvePoint } from '@/lib/media/speedCurve';
import { defaultSpeedCurve } from '@/lib/media/speedCurveEditing';
import { editorChromeColors as chrome } from '@/lib/theme';
import type { EditorClip } from '@/src/types/create';
import { SpeedCurveGraph } from './SpeedCurveGraph';
import { SpeedSheet } from './SpeedSheet';

/** Supplied only when the caller can preview, save and export this clip's curve. */
export type CurveSpeedSession = {
  clipId: string;
  points: readonly SpeedCurvePoint[] | null;
  sourcePosition: number;
  onChange: (points: SpeedCurvePoint[] | null) => boolean;
  onSeek: (sourceSeconds: number) => void;
  onFinish: (apply: boolean) => void;
};

// These are artwork only; the reference preset curves have not yet been implemented.
const unavailablePresets = [
  { name: 'Montage', shape: [0.52, 0.49, 0.35, 0.19, 0.18, 0.42, 0.78, 0.84, 0.63, 0.53, 0.52] },
  { name: 'Highlight', shape: [0.48, 0.35, 0.22, 0.38, 0.79, 0.82, 0.37, 0.20, 0.28, 0.46, 0.49] },
  { name: 'Bullet', shape: [0.24, 0.24, 0.29, 0.58, 0.81, 0.83, 0.68, 0.35, 0.25, 0.24, 0.24] },
  { name: 'Jump Cut', shape: [0.79, 0.79, 0.74, 0.46, 0.22, 0.19, 0.34, 0.67, 0.78, 0.79, 0.79] },
  { name: 'Flash In', shape: [0.23, 0.23, 0.24, 0.28, 0.38, 0.50, 0.59, 0.63, 0.64, 0.64, 0.64] },
  { name: 'Flash Out', shape: [0.64, 0.64, 0.63, 0.59, 0.50, 0.38, 0.28, 0.24, 0.23, 0.23, 0.23] },
] as const;

function PresetArtwork({ shape }: { shape: readonly number[] }) {
  const width = 48, height = 48, inset = 5;
  return <View pointerEvents="none" style={{ width: width + inset * 2, height: height + inset * 2 }}>
    {[0.25, 0.75].map((y) => <View key={y} style={[styles.artGuide, { top: inset + y * height }]} />)}
    {shape.slice(1).map((y, index) => {
      const x1 = inset + index * width / (shape.length - 1), x2 = inset + (index + 1) * width / (shape.length - 1);
      const y1 = inset + shape[index] * height, y2 = inset + y * height;
      const length = Math.hypot(x2 - x1, y2 - y1);
      return <View key={index} style={[styles.artLine, { left: (x1 + x2 - length) / 2, top: (y1 + y2) / 2, width: length,
        transform: [{ rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad` }] }]} />;
    })}
  </View>;
}

export function CurveSpeedSheet({ clip, session, value, baseRate, onChangeSpeed, onDone, onCustomChange }: {
  clip: EditorClip; session: CurveSpeedSession; value: number; baseRate: number;
  onChangeSpeed: (speed: number) => boolean; onDone: () => void; onCustomChange: (open: boolean) => void;
}) {
  const [screen, setScreen] = useState<'normal' | 'curve' | 'custom'>('normal');
  const [notice, setNotice] = useState('');
  const change = (points: SpeedCurvePoint[] | null) => {
    const ok = session.onChange(points);
    setNotice(ok ? '' : 'This curve is unavailable for this clip.');
    return ok;
  };
  if (screen === 'normal') return <SpeedSheet value={value} onChange={onChangeSpeed} onDone={onDone} onCurve={() => setScreen('curve')} />;
  if (screen === 'custom' && session.points) return <View>
    <SpeedCurveGraph points={session.points} sourceDuration={clip.sourceDuration} start={clip.start} end={clip.end}
      sourcePosition={session.sourcePosition} baseRate={baseRate}
      onChange={change} onSeek={session.onSeek} onDone={() => { onCustomChange(false); setScreen('curve'); }} />
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
  </View>;
  return <View style={styles.sheet}>
    <View style={styles.header}>
      <View style={styles.tabs}>
        <Pressable accessibilityRole="tab" accessibilityState={{ selected: false }} onPress={() => { if (change(null)) setScreen('normal'); }} style={styles.tab}><Text style={styles.tabText}>Normal</Text></Pressable>
        <View accessibilityRole="tab" accessibilityState={{ selected: true }} style={styles.selectedTab}><Text style={styles.selectedText}>Curve</Text></View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Done" onPress={onDone} style={styles.done}><Ionicons name="checkmark" size={30} color={chrome.text} /></Pressable>
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presets}>
      <Pressable accessibilityRole="button" accessibilityLabel="None" accessibilityState={{ selected: !session.points }} onPress={() => change(null)} style={styles.preset}>
        <View style={[styles.tile, !session.points && styles.activeTile]}><Ionicons name="ban-outline" size={32} color={chrome.text} /></View><Text style={styles.label}>None</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Custom" accessibilityState={{ selected: !!session.points }} onPress={() => { if (session.points || change(defaultSpeedCurve())) { onCustomChange(true); setScreen('custom'); } }} style={styles.preset}>
        <View style={[styles.tile, session.points && styles.activeTile]}><Ionicons name="options-outline" size={32} color={chrome.text} /></View><Text style={styles.label}>Custom</Text>
      </Pressable>
      {unavailablePresets.map(({ name, shape }) => <Pressable key={name} accessibilityRole="button" accessibilityLabel={`${name}, not yet available`} accessibilityState={{ disabled: true }} disabled style={styles.preset}>
        <View style={styles.tile}><PresetArtwork shape={shape} /></View><Text style={styles.label}>{name}</Text>
      </Pressable>)}
    </ScrollView>
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  sheet: { minHeight: 170, backgroundColor: chrome.dock, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingBottom: 12 },
  header: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  tabs: { flexDirection: 'row', borderRadius: 30, backgroundColor: chrome.surfaceRaised, padding: 2 },
  tab: { minHeight: 38, minWidth: 62, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 },
  selectedTab: { minHeight: 38, minWidth: 62, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10, borderRadius: 24, backgroundColor: chrome.shareSecondary },
  tabText: { color: chrome.subtle, fontSize: 15, fontWeight: '600' },
  selectedText: { color: chrome.text, fontSize: 15, fontWeight: '600' },
  done: { position: 'absolute', right: 18, width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  presets: { paddingHorizontal: 18, paddingTop: 8, gap: 16 },
  preset: { width: 68, alignItems: 'center', gap: 6 },
  tile: { width: 60, height: 60, backgroundColor: chrome.surfaceRaised, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  activeTile: { borderColor: chrome.text },
  artGuide: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed', borderColor: chrome.shareSecondary },
  artLine: { position: 'absolute', height: 3, borderRadius: 2, backgroundColor: chrome.text },
  label: { color: chrome.text, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  notice: { color: chrome.text, backgroundColor: chrome.dock, textAlign: 'center', fontSize: 12, padding: 4 },
});
