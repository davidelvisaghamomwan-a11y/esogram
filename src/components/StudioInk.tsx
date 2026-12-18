import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import type { StoryDrawStroke } from '../navigation/storyDrawDraft';
import { colors, TOUCH } from '../theme';
import { useEditorStore } from '../store/editorStore';

type Brush = { color: string; size: number; erase: boolean };
export const initialBrush: Brush = { color: colors.text, size: 5, erase: false };

export function InkTools({ brush, change }: { brush: Brush; change: (brush: Brush) => void }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' }}>
    {[colors.text, colors.danger, colors.primary, colors.firstDraft].map(color =>
      <Pressable key={color} accessibilityLabel={'Pen ' + color} style={{ padding: 10 }}
        onPress={() => change({ ...brush, color, erase: false })}>
        <View style={{ width: 28, aspectRatio: 1, borderRadius: 14, backgroundColor: color,
          borderWidth: color === brush.color && !brush.erase ? 3 : 0, borderColor: colors.secondary }} />
      </Pressable>)}
    <Pressable onPress={() => change({ ...brush, size: brush.size >= 15 ? 2 : brush.size + 3 })}>
      <Text style={styles.button}>{brush.size}px</Text>
    </Pressable>
    <Pressable onPress={() => change({ ...brush, erase: !brush.erase })}>
      <Text style={styles.button}>{brush.erase ? 'Pen' : 'Eraser'}</Text>
    </Pressable>
    <Pressable onPress={() => useEditorStore.setState(state => ({ ink: state.ink.slice(0, -1) }))}>
      <Text style={styles.button}>Undo</Text>
    </Pressable>
  </View>;
}

export function StudioInk({ brush, width, height }: { brush?: Brush; width: number; height: number }) {
  const ink = useEditorStore(state => state.ink);
  const stroke = useRef<StoryDrawStroke | null>(null);
  const [pending, setPending] = useState<StoryDrawStroke | null>(null);
  const move = ({ nativeEvent: { locationX, locationY } }: GestureResponderEvent) => {
    if (!brush) return;
    const point = { x: locationX / width, y: locationY / height };
    if (brush.erase) {
      useEditorStore.setState(state => ({ ink: state.ink.filter(line =>
        !line.points.some(p => Math.hypot((point.x - p.x) * width, (point.y - p.y) * height) < 18)) }));
      return;
    }
    const line = stroke.current ?? { id: String(Date.now()), color: brush.color, size: brush.size * 360 / width,
      points: [], pen: 'marker' as const };
    stroke.current = { ...line, points: [...line.points, point] };
    setPending(stroke.current);
  };
  const finish = () => {
    const line = stroke.current;
    if (line) useEditorStore.setState(state => ({ ink: [...state.ink, line] }));
    stroke.current = null;
    setPending(null);
  };
  return <View style={StyleSheet.absoluteFill} pointerEvents={brush ? 'box-only' : 'none'}
    onStartShouldSetResponder={() => !!brush} onResponderGrant={move} onResponderMove={move}
    onResponderRelease={finish} onResponderTerminate={finish}>
    {(pending ? [...ink, pending] : ink).map(line => line.points.map((p, i) => {
      const prev = line.points[i - 1] ?? p;
      const dx = (p.x - prev.x) * width, dy = (p.y - prev.y) * height;
      const size = line.size * width / 360;
      const length = Math.hypot(dx, dy) + size;
      return <View key={line.id + ':' + i} style={{ position: 'absolute', backgroundColor: line.color,
        width: length, height: size, borderRadius: size / 2, left: p.x * width - (dx + length) / 2,
        top: p.y * height - (dy + size) / 2, transform: [{ rotate: Math.atan2(dy, dx) + 'rad' }] }} />;
    }))}
  </View>;
}

const styles = StyleSheet.create({ button: { color: colors.text, minWidth: TOUCH, lineHeight: TOUCH } });
