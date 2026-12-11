/**
 * One word or emoji laid on a photo in the edit step.
 *
 * - One finger drags it.
 * - Two fingers pinch it bigger or smaller.
 * - A tap without a drag asks the screen to open the text again.
 *
 * The position is a share of the photo (0 - 1), so the overlay keeps its place
 * when the preview is a different size.
 */
import { useRef } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';

export type PhotoOverlayItem = {
  id: string;
  text: string;
  /** Left edge, as a share of the photo width. */
  x: number;
  /** Top edge, as a share of the photo height. */
  y: number;
  scale: number;
};

type Props = {
  item: PhotoOverlayItem;
  width: number;
  height: number;
  /** Font size at scale 1. */
  fontSize: number;
  selected: boolean;
  onSelect: (id: string) => void;
  onTap: (id: string) => void;
  onChange: (id: string, patch: Partial<Pick<PhotoOverlayItem, 'x' | 'y' | 'scale'>>) => void;
};

const MIN_SCALE = 0.4;
const MAX_SCALE = 4;

function spread(touches: { pageX: number; pageY: number }[]): number {
  const [first, second] = touches;
  if (!first || !second) return 0;
  return Math.hypot(first.pageX - second.pageX, first.pageY - second.pageY);
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export function PhotoOverlay({
  item,
  width,
  height,
  fontSize,
  selected,
  onSelect,
  onTap,
  onChange,
}: Props) {
  // The responder is built once; every handler reads the latest props here.
  const live = useRef({ item, width, height, onSelect, onTap, onChange });
  live.current = { item, width, height, onSelect, onTap, onChange };

  const start = useRef({ x: item.x, y: item.y, scale: item.scale, pinch: 0, moved: false });

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        const touches = event.nativeEvent.touches;
        start.current = {
          x: live.current.item.x,
          y: live.current.item.y,
          scale: live.current.item.scale,
          pinch: touches.length >= 2 ? spread(touches) : 0,
          moved: false,
        };
        live.current.onSelect(live.current.item.id);
      },
      onPanResponderMove: (event, gesture) => {
        const touches = event.nativeEvent.touches;
        // Two fingers resize, for text and for emoji alike.
        if (touches.length >= 2) {
          const now = spread(touches);
          if (!start.current.pinch) {
            start.current.pinch = now;
          }
          if (start.current.pinch > 0) {
            start.current.moved = true;
            live.current.onChange(live.current.item.id, {
              scale: clamp(start.current.scale * (now / start.current.pinch), MIN_SCALE, MAX_SCALE),
            });
          }
          return;
        }
        if (!start.current.moved && Math.abs(gesture.dx) + Math.abs(gesture.dy) < 6) return;
        start.current.moved = true;
        live.current.onChange(live.current.item.id, {
          x: clamp(start.current.x + gesture.dx / Math.max(1, live.current.width), 0, 0.9),
          y: clamp(start.current.y + gesture.dy / Math.max(1, live.current.height), 0, 0.9),
        });
      },
      onPanResponderRelease: () => {
        // A tap with no drag opens the text again; a sticker stays as it is.
        if (!start.current.moved) live.current.onTap(live.current.item.id);
      },
    })
  ).current;

  return (
    <View
      {...responder.panHandlers}
      style={[
        styles.wrap,
        { transform: [{ translateX: item.x * width }, { translateY: item.y * height }, { scale: item.scale }] },
        selected ? styles.selected : null,
      ]}
      accessibilityRole="button"
      accessibilityLabel="Move with one finger, resize with two fingers, tap to edit">
      <Text style={[styles.text, { fontSize }]} numberOfLines={2}>
        {item.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    top: 0,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  selected: { borderColor: 'rgba(255,255,255,0.9)', borderStyle: 'dashed' },
  text: {
    color: '#FFFFFF',
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
});
