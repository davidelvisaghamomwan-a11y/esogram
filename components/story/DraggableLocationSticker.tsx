import { useMemo, useRef } from 'react';
import { PanResponder, View } from 'react-native';
import { LocationSticker } from '@/components/story/LocationSticker';
import type { StorySticker } from '@/lib/storyData';

type PlaceSticker = Extract<StorySticker, { type: 'location' }>;
type Position = { x: number; y: number; scale: number };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const distance = (touches: readonly { pageX: number; pageY: number }[]) => touches.length < 2 ? 0 : Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);

export function DraggableLocationSticker({ sticker, width, height, onChange, onTap }: {
  sticker: PlaceSticker; width: number; height: number; onChange: (position: Position) => void; onTap: () => void;
}) {
  const current = useRef<Position>({ x: sticker.x, y: sticker.y, scale: sticker.scale ?? 1 });
  const origin = useRef(current.current);
  const pinchStart = useRef(0);
  const pinchScale = useRef(1);
  const didPinch = useRef(false);
  const handlers = useRef({ onChange, onTap });
  handlers.current = { onChange, onTap };
  current.current = { x: sticker.x, y: sticker.y, scale: sticker.scale ?? 1 };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { origin.current = current.current; pinchStart.current = 0; didPinch.current = false; },
    onPanResponderMove: (event, gesture) => {
      const touches = event.nativeEvent.touches;
      let next: Position;
      if (touches.length >= 2) {
        didPinch.current = true;
        const d = distance(touches);
        if (!pinchStart.current) { pinchStart.current = d; pinchScale.current = current.current.scale; }
        next = { ...current.current, scale: clamp(pinchScale.current * d / (pinchStart.current || 1), 0.5, 2) };
      } else {
        if (didPinch.current) return;
        next = { ...current.current, x: clamp(origin.current.x + gesture.dx / width, 0.04, 0.96), y: clamp(origin.current.y + gesture.dy / height, 0.04, 0.96) };
      }
      current.current = next;
      handlers.current.onChange(next);
    },
    onPanResponderRelease: (_event, gesture) => {
      if (!didPinch.current && Math.hypot(gesture.dx, gesture.dy) < 5) handlers.current.onTap();
    },
  }), [height, width]);
  return <View accessible accessibilityRole="button" accessibilityLabel={`Edit location ${sticker.name}`} onAccessibilityTap={onTap}
    style={{ position: 'absolute', left: `${sticker.x * 100}%`, top: `${sticker.y * 100}%`, transform: [{ translateX: '-50%' }, { translateY: '-50%' }, { scale: sticker.scale ?? 1 }] }} {...pan.panHandlers}>
    <LocationSticker name={sticker.name} variant={sticker.style} />
  </View>;
}
