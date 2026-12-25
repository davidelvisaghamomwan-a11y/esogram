import { Ionicons } from '@expo/vector-icons';
import { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { TOUCH_TARGET } from '@/lib/layout';
import { compileSpeedCurve, type SpeedCurvePoint } from '@/lib/media/speedCurve';
import { addSpeedCurvePoint, curveRateAtY, curveSourceAtX, curveYAtRate, defaultSpeedCurve, removeSpeedCurvePoint, updateSpeedCurveRate } from '@/lib/media/speedCurveEditing';
import { editorChromeColors as chrome } from '@/lib/theme';

type Props = {
  points: readonly SpeedCurvePoint[];
  sourceDuration: number;
  start: number;
  end: number;
  sourcePosition: number;
  baseRate?: number;
  onChange: (points: SpeedCurvePoint[]) => boolean | void;
  onDone: () => void;
  onSeek?: (sourcePosition: number) => void;
};

function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

function CurvePoint({ point, x, height, index, selected, onSelect, onRate }: {
  point: SpeedCurvePoint; x: number; height: number; index: number; selected: boolean;
  onSelect: (source: number) => void; onRate: (source: number, rate: number) => void;
}) {
  const state = useRef({ point, height, onSelect, onRate });
  state.current = { point, height, onSelect, onRate };
  const originY = useRef(0);
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      const current = state.current;
      originY.current = curveYAtRate(current.point.rate) * current.height;
      current.onSelect(current.point.source);
    },
    onPanResponderMove: (_event, gesture) => {
      const current = state.current;
      current.onRate(current.point.source, curveRateAtY((originY.current + gesture.dy) / current.height));
    },
  }), []);
  return <View accessible accessibilityRole="adjustable" accessibilityLabel={`Curve point ${index + 1}`}
    accessibilityValue={{ text: `${point.rate.toFixed(1)}x` }} accessibilityState={{ selected }}
    accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
    onAccessibilityAction={(event) => {
      const delta = event.nativeEvent.actionName === 'increment' ? 0.1 : -0.1;
      onSelect(point.source); onRate(point.source, Math.max(0.1, Math.min(10, Math.round((point.rate + delta) * 10) / 10)));
    }} {...pan.panHandlers} style={[styles.pointTarget, { left: x - TOUCH_TARGET / 2, top: curveYAtRate(point.rate) * height - TOUCH_TARGET / 2 }]}>
    <View pointerEvents="none" style={[styles.point, selected && styles.pointSelected]} />
  </View>;
}

/** Custom graph used for testing until Curve is wired to playback and export. */
export function SpeedCurveGraph({ points, sourceDuration, start, end, sourcePosition, baseRate = 1, onChange, onDone, onSeek }: Props) {
  const { height: windowHeight } = useWindowDimensions();
  const height = Math.max(120, Math.min(236, windowHeight * 0.28));
  const [width, setWidth] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const scrubState = useRef({ width, start, end, onSeek });
  scrubState.current = { width, start, end, onSeek };
  const scrubOrigin = useRef(0);
  const scrub = (x: number) => {
    const current = scrubState.current;
    const source = curveSourceAtX(x, current.width, current.start, current.end);
    if (source === null || !current.onSeek) return;
    setSelected(null);
    setNotice('');
    current.onSeek(source);
  };
  const scrubRef = useRef(scrub);
  scrubRef.current = scrub;
  const scrubPan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => Boolean(scrubState.current.onSeek),
    onMoveShouldSetPanResponder: () => Boolean(scrubState.current.onSeek),
    onPanResponderGrant: (event) => { scrubOrigin.current = event.nativeEvent.locationX; scrubRef.current(scrubOrigin.current); },
    onPanResponderMove: (_event, gesture) => scrubRef.current(scrubOrigin.current + gesture.dx),
  }), []);
  const current = useRef(points);
  current.current = points;
  const visual = useMemo(() => compileSpeedCurve(points, sourceDuration, start, end), [points, sourceDuration, start, end]);
  const duration = useMemo(() => compileSpeedCurve(points, sourceDuration, start, end, baseRate).duration, [points, sourceDuration, start, end, baseRate]);
  const selectedIndex = selected === null ? -1 : points.findIndex((point) => point.source === selected);
  const canDelete = selectedIndex > 0 && selectedIndex < points.length - 1;
  const position = Math.max(start, Math.min(end, sourcePosition));
  const setPoints = (next: SpeedCurvePoint[] | null) => {
    if (!next) return false;
    if (onChange(next) === false) return false;
    current.current = next;
    setNotice('');
    return true;
  };
  const select = (source: number) => { setSelected(source); setNotice(''); onSeek?.(source * sourceDuration); };
  const changeRate = (source: number, rate: number) => { setPoints(updateSpeedCurveRate(current.current, source, rate)); };
  const samples = Array.from({ length: 61 }, (_, index) => {
    const x = width * index / 60;
    const source = start + (end - start) * index / 60;
    return { x, y: curveYAtRate(visual.rateAt(source)) * height };
  });
  return <View style={styles.sheet}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Reset curve" onPress={() => { setPoints(defaultSpeedCurve()); setSelected(null); }} style={styles.reset}>
        <Ionicons name="arrow-undo-outline" size={22} color={chrome.subtle} /><Text style={styles.resetText}>Reset</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Done" onPress={onDone} style={styles.done}><Ionicons name="checkmark" size={30} color={chrome.text} /></Pressable>
    </View>
    <View style={[styles.graph, { height }]} onLayout={(event) => setWidth(Math.max(1, event.nativeEvent.layout.width))}>
      <View accessible={Boolean(onSeek)} accessibilityRole="adjustable" accessibilityLabel="Curve playhead"
        accessibilityValue={{ text: `${clock(position - start)} / ${clock(end - start)}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          if (!onSeek) return;
          const delta = (end - start) / 100 * (event.nativeEvent.actionName === 'increment' ? 1 : -1);
          setSelected(null); setNotice(''); onSeek(Math.max(start, Math.min(end, position + delta)));
        }} {...scrubPan.panHandlers} style={StyleSheet.absoluteFill} />
      {[0.25, 0.75].map((value) => <View key={value} pointerEvents="none" style={[styles.guide, { top: height * value }]} />)}
      <Text pointerEvents="none" style={[styles.axis, { top: 5 }]}>10x</Text>
      <Text pointerEvents="none" style={[styles.axis, { top: height / 2 - 8 }]}>1x</Text>
      <Text pointerEvents="none" style={[styles.axis, { bottom: 5 }]}>0.1x</Text>
      {samples.slice(1).map((endPoint, index) => {
        const begin = samples[index], dx = endPoint.x - begin.x, dy = endPoint.y - begin.y;
        const length = Math.sqrt(dx * dx + dy * dy);
        return <View key={index} pointerEvents="none" style={[styles.line, { left: (begin.x + endPoint.x - length) / 2,
          top: (begin.y + endPoint.y) / 2, width: length, transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }] }]} />;
      })}
      <View pointerEvents="none" style={[styles.playhead, { left: (position - start) / (end - start) * width }]} />
      {points.map((point, index) => {
        const source = point.source * sourceDuration;
        if (source < start || source > end) return null;
        return <CurvePoint key={point.source} point={point} index={index} height={height} selected={point.source === selected}
          x={(source - start) / (end - start) * width} onSelect={select} onRate={changeRate} />;
      })}
    </View>
    <View style={styles.footer}>
      <Text style={styles.duration}>Duration: {clock((end - start) / baseRate)} <Text style={styles.output}>→ {clock(duration)}</Text></Text>
      <Pressable accessibilityRole="button" accessibilityLabel={canDelete ? 'Delete point' : 'Add point'} style={styles.action} onPress={() => {
        if (canDelete && selected !== null) { if (setPoints(removeSpeedCurvePoint(current.current, selected))) setSelected(null); return; }
        const source = position / sourceDuration;
        if (setPoints(addSpeedCurvePoint(current.current, source))) setSelected(source);
        else setNotice('Move the playhead between points.');
      }}><Ionicons name={canDelete ? 'remove' : 'add'} size={20} color={chrome.actionText} /><Text style={styles.actionText}>{canDelete ? 'Delete point' : 'Add point'}</Text></Pressable>
    </View>
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  sheet: { backgroundColor: chrome.dock, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 17, paddingBottom: 10 },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reset: { minWidth: TOUCH_TARGET, minHeight: TOUCH_TARGET, flexDirection: 'row', alignItems: 'center', gap: 4 },
  resetText: { color: chrome.subtle, fontSize: 14, fontWeight: '600' },
  done: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  graph: { marginHorizontal: 1, borderWidth: 1, borderColor: chrome.shareSecondary },
  guide: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed', borderColor: chrome.shareSecondary },
  axis: { position: 'absolute', left: 6, color: chrome.subtle, fontSize: 12 },
  line: { position: 'absolute', height: 1.5, backgroundColor: chrome.primary },
  playhead: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: chrome.text },
  pointTarget: { position: 'absolute', width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  point: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: chrome.text, backgroundColor: chrome.canvas },
  pointSelected: { backgroundColor: chrome.text },
  footer: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  duration: { color: chrome.subtle, fontSize: 13, flexShrink: 1 },
  output: { color: chrome.text, fontWeight: '600' },
  action: { minHeight: TOUCH_TARGET, borderRadius: 24, backgroundColor: chrome.text, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 4 },
  actionText: { color: chrome.actionText, fontSize: 14, fontWeight: '600' },
  notice: { color: chrome.subtle, fontSize: 12 },
});
