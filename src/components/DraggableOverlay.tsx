/** A box that can be dragged around the 9:16 preview. */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { PanResponder, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { clamp } from '../utils/format';

type Props = {
  x: number;
  y: number;
  containerWidth: number;
  containerHeight: number;
  onMove: (x: number, y: number) => void;
  children: ReactNode;
  selected?: boolean;
  zIndex?: number;
  style?: StyleProp<ViewStyle>;
};

export function DraggableOverlay({
  x,
  y,
  containerWidth,
  containerHeight,
  onMove,
  children,
  selected = false,
  zIndex = 5,
  style,
}: Props) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const start = useRef({ x, y });
  const latest = useRef({ x, y, containerWidth, containerHeight, onMove });
  latest.current = { x, y, containerWidth, containerHeight, onMove };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_event, gesture) =>
          Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4,
        onMoveShouldSetPanResponderCapture: (_event, gesture) =>
          Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4,
        onPanResponderGrant: () => {
          start.current = { x: latest.current.x, y: latest.current.y };
        },
        onPanResponderMove: (_event, gesture) => {
          const current = latest.current;
          if (current.containerWidth <= 0 || current.containerHeight <= 0) return;
          current.onMove(
            start.current.x + gesture.dx / current.containerWidth,
            start.current.y + gesture.dy / current.containerHeight
          );
        },
      }),
    []
  );

  if (containerWidth <= 0 || containerHeight <= 0) return null;
  const left = clamp(x * containerWidth - size.w / 2, 0, Math.max(0, containerWidth - size.w));
  const top = clamp(y * containerHeight - size.h / 2, 0, Math.max(0, containerHeight - size.h));

  return (
    <View
      style={[styles.box, { left, top, zIndex }, selected ? styles.selected : null, style]}
      {...pan.panHandlers}>
      <View onLayout={(event) => setSize({ w: event.nativeEvent.layout.width, h: event.nativeEvent.layout.height })}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    position: 'absolute',
  },
  selected: {
    borderWidth: 1,
    borderColor: '#FFFFFF',
    borderStyle: 'dashed',
    borderRadius: 6,
  },
});
