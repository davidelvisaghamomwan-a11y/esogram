import { useCallback, useMemo, useRef } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { editorChromeColors as chrome } from '@/lib/theme';

type Props = {
  min: number;
  max: number;
  start: number;
  end: number;
  width: number;
  onChange: (start: number, end: number) => void;
  onInteractionChange?: (active: boolean) => void;
};

/** Two draggable and accessible edges on the same strip as the video playhead. */
export function EffectRangeHandles(props: Props) {
  const values = useRef(props);
  values.current = props;
  const origins = useRef({ start: 0, end: 0 });
  const change = useCallback((edge: 'start' | 'end', value: number) => {
    const { min, max, start, end, onChange } = values.current;
    const gap = Math.min(0.1, Math.max(0, max - min));
    const rounded = Math.round(value * 100) / 100;
    if (edge === 'start') onChange(Math.max(min, Math.min(end - gap, rounded)), end);
    else onChange(start, Math.min(max, Math.max(start + gap, rounded)));
  }, []);
  const makePan = useCallback((edge: 'start' | 'end') => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      origins.current[edge] = values.current[edge];
      values.current.onInteractionChange?.(true);
    },
    onPanResponderMove: (_event, gesture) => {
      const { width, min, max } = values.current;
      if (width > 0) change(edge, origins.current[edge] + gesture.dx / width * (max - min));
    },
    onPanResponderRelease: () => values.current.onInteractionChange?.(false),
    onPanResponderTerminate: () => values.current.onInteractionChange?.(false),
  }), [change]);
  const left = useMemo(() => makePan('start'), [makePan]);
  const right = useMemo(() => makePan('end'), [makePan]);
  const total = Math.max(0.001, props.max - props.min);
  const startPct = Math.max(0, Math.min(100, (props.start - props.min) / total * 100));
  const endPct = Math.max(startPct, Math.min(100, (props.end - props.min) / total * 100));
  const handle = (edge: 'start' | 'end', percent: number) => {
    const value = props[edge];
    return <View key={edge} {...(edge === 'start' ? left.panHandlers : right.panHandlers)}
      accessible accessibilityRole="adjustable" accessibilityLabel={edge === 'start' ? 'Effect start' : 'Effect end'}
      accessibilityValue={{ min: props.min, max: props.max, now: value, text: `${value.toFixed(1)} seconds` }}
      aria-valuemin={props.min} aria-valuemax={props.max} aria-valuenow={value}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'increment') change(edge, value + 0.1);
        if (nativeEvent.actionName === 'decrement') change(edge, value - 0.1);
      }}
      style={[styles.handle, { left: `${percent}%` }]}>
      <View style={styles.grip} />
    </View>;
  };
  return <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    <View pointerEvents="none" style={[styles.selection, { left: `${startPct}%`, width: `${endPct - startPct}%` }]} />
    {handle('start', startPct)}
    {handle('end', endPct)}
  </View>;
}

const styles = StyleSheet.create({
  selection: { position: 'absolute', top: 2, bottom: 2, borderWidth: 2, borderColor: chrome.text, backgroundColor: chrome.effectRange, opacity: 0.42 },
  handle: { position: 'absolute', top: 0, bottom: 0, width: 48, marginLeft: -24, alignItems: 'center', justifyContent: 'center' },
  grip: { width: 7, height: 40, borderRadius: 3, backgroundColor: chrome.text },
});
