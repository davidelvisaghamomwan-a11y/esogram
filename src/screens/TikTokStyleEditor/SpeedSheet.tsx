import { Ionicons } from '@expo/vector-icons';
import { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome } from '@/lib/theme';
import { SPEED_SCALE_ANCHORS, speedAtPosition, speedPosition } from '@/lib/media/speedScale';

export function SpeedSheet({ value, onChange, onDone, onCurve }: { value: number; onChange: (speed: number) => boolean; onDone: () => void; onCurve?: () => void }) {
  const [width, setWidth] = useState(1);
  const [notice, setNotice] = useState('');
  const state = useRef({ width, value, onChange });
  state.current = { width, value, onChange };
  const origin = useRef(0);
  const select = (x: number) => {
    const current = state.current;
    const rate = speedAtPosition(x / Math.max(1, current.width));
    setNotice(current.onChange(rate) ? '' : 'This speed is unavailable for this clip.');
  };
  const selectRef = useRef(select);
  selectRef.current = select;
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => { origin.current = event.nativeEvent.locationX; selectRef.current(origin.current); },
    onPanResponderMove: (_event, gesture) => selectRef.current(origin.current + gesture.dx),
  }), []);
  return <View style={styles.sheet}>
    <View style={styles.header}>
      <View style={styles.tabs}>
        <View accessibilityRole="tab" accessibilityState={{ selected: true }} style={styles.selectedTab}><Text style={styles.selectedText}>Normal</Text></View>
        <Pressable accessibilityRole="tab" accessibilityLabel={onCurve ? 'Curve' : 'Curve, not yet available'} accessibilityState={{ disabled: !onCurve }} disabled={!onCurve} onPress={onCurve} style={styles.tab}><Text style={styles.tabText}>Curve</Text></Pressable>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Done" onPress={onDone} style={styles.done}><Ionicons name="checkmark" size={30} color={chrome.text} /></Pressable>
    </View>
    <View style={styles.scaleLabels}>{SPEED_SCALE_ANCHORS.map((v) => <Text key={v} style={styles.scaleLabel}>{v}x</Text>)}</View>
    <View style={styles.track} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} accessibilityRole="adjustable" accessibilityLabel="Clip speed" accessibilityValue={{ text: `${value}x` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => { const delta = event.nativeEvent.actionName === 'increment' ? 0.1 : -0.1; const rate = Math.round((value + delta) * 10) / 10; setNotice(onChange(rate) ? '' : 'This speed is unavailable for this clip.'); }} {...pan.panHandlers}>
      {Array.from({ length: 21 }, (_, i) => <View key={i} pointerEvents="none" style={[styles.tick, i % 5 === 0 && styles.majorTick, { left: `${i * 5}%` }]} />)}
      <View pointerEvents="none" style={[styles.thumb, { left: `${speedPosition(value) * 100}%` }]} />
    </View>
    <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice || `${value}x`}</Text>
  </View>;
}

const styles = StyleSheet.create({
  sheet: { minHeight: 170, backgroundColor: chrome.dock, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingBottom: 10 },
  header: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', borderRadius: 30, backgroundColor: chrome.surfaceRaised, padding: 2 },
  tab: { minHeight: 38, minWidth: 62, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 },
  selectedTab: { minHeight: 38, minWidth: 62, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10, borderRadius: 24, backgroundColor: chrome.shareSecondary },
  tabText: { color: chrome.subtle, fontSize: 15, fontWeight: '600' },
  selectedText: { color: chrome.text, fontSize: 15, fontWeight: '600' },
  done: { position: 'absolute', right: 0, width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  scaleLabels: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 12 },
  scaleLabel: { color: chrome.subtle, fontSize: 12 },
  track: { height: TOUCH_TARGET, marginHorizontal: 9, justifyContent: 'center' },
  tick: { position: 'absolute', width: 1, height: 10, backgroundColor: chrome.subtle },
  majorTick: { width: 2, height: 17, backgroundColor: chrome.text },
  thumb: { position: 'absolute', width: 22, height: 22, marginLeft: -10, borderRadius: 11, backgroundColor: chrome.text },
  notice: { color: chrome.subtle, fontSize: 11, textAlign: 'center', minHeight: 14 },
});
