/**
 * A GIPHY GIF as a sticker on a story or a reel.
 *
 * It sits on top of the media, like a sticker, not under it:
 *   - drag with one finger;
 *   - pinch with two fingers to scale;
 *   - twist two fingers, or drag the round handle, to rotate;
 *   - the X removes it.
 *
 * Transparent background: a GIPHY sticker stays a sticker.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { GIPHY_COLORS } from '@/config/giphy';
import { gifPreview, type GiphyGif } from '@/lib/giphy';

export type GifStickerTransform = {
  x: number;
  y: number;
  scale: number;
  rotation: number;
};

type Props = {
  gif: GiphyGif;
  x: number;
  y: number;
  scale?: number;
  rotation?: number;
  width: number;
  height: number;
  selected?: boolean;
  onSelect?: () => void;
  onChange: (next: GifStickerTransform) => void;
  onRemove?: () => void;
  onDragStart?: () => void;
  onDragEnd?: (x: number, y: number) => void;
  onDragCancel?: () => void;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function angleOf(a: { pageX: number; pageY: number }, b: { pageX: number; pageY: number }) {
  return (Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX) * 180) / Math.PI;
}

export function GifSticker({
  gif,
  x,
  y,
  scale = 1,
  rotation = 0,
  width,
  height,
  selected = false,
  onSelect,
  onChange,
  onRemove,
  onDragStart,
  onDragEnd,
  onDragCancel,
}: Props) {
  const [position, setPosition] = useState({ x, y });
  const [size, setSize] = useState(scale);
  const [angle, setAngle] = useState(rotation);
  const origin = useRef({ x, y });
  const base = useRef({ scale, rotation });
  const pinch = useRef<{ distance: number; angle: number } | null>(null);
  const dragged = useRef(false);
  const wasPinching = useRef(false);
  const dragCallbacks = useRef({ onDragStart, onDragEnd, onDragCancel });
  dragCallbacks.current = { onDragStart, onDragEnd, onDragCancel };
  const latest = useRef<GifStickerTransform>({ x, y, scale, rotation });

  useEffect(() => {
    latest.current = { x: position.x, y: position.y, scale: size, rotation: angle };
  }, [angle, position, size]);

  const commit = (next: GifStickerTransform) => {
    latest.current = next;
    onChange(next);
  };

  const dragPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          origin.current = { x: latest.current.x, y: latest.current.y };
          base.current = { scale: latest.current.scale, rotation: latest.current.rotation };
          pinch.current = null;
          dragged.current = false;
          wasPinching.current = false;
          onSelect?.();
        },
        onPanResponderMove: (event, gesture) => {
          const touches = event.nativeEvent.touches;
          if (touches.length >= 2) {
            if (dragged.current) dragCallbacks.current.onDragCancel?.();
            dragged.current = false;
            wasPinching.current = true;
            const [a, b] = touches;
            const distance = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
            const twist = angleOf(a, b);
            if (!pinch.current) pinch.current = { distance, angle: twist };
            const nextScale = clamp(
              base.current.scale * (distance / Math.max(1, pinch.current.distance)),
              0.3,
              3.5
            );
            const nextRotation = base.current.rotation + (twist - pinch.current.angle);
            setSize(nextScale);
            setAngle(nextRotation);
            latest.current = { ...latest.current, scale: nextScale, rotation: nextRotation };
            return;
          }
          if (wasPinching.current) return;
          if (!dragged.current && Math.abs(gesture.dx) + Math.abs(gesture.dy) > 3) {
            dragged.current = true;
            dragCallbacks.current.onDragStart?.();
          }
          const next = {
            x: clamp(origin.current.x + gesture.dx / width, 0.03, 0.97),
            y: clamp(origin.current.y + gesture.dy / height, 0.03, 0.97),
          };
          latest.current = { ...latest.current, ...next };
          setPosition(next);
        },
        onPanResponderRelease: () => {
          pinch.current = null;
          commit({
            x: latest.current.x,
            y: latest.current.y,
            scale: latest.current.scale,
            rotation: latest.current.rotation,
          });
          if (dragged.current) dragCallbacks.current.onDragEnd?.(latest.current.x, latest.current.y);
        },
        onPanResponderTerminate: () => {
          pinch.current = null;
          if (dragged.current) dragCallbacks.current.onDragCancel?.();
        },
      }),
    [height, onSelect, width]
  );

  const rotatePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          base.current = { scale: latest.current.scale, rotation: latest.current.rotation };
          onSelect?.();
        },
        onPanResponderMove: (_event, gesture) => {
          setAngle(clamp(base.current.rotation + gesture.dx * 0.7, -180, 180));
        },
        onPanResponderRelease: () => {
          commit({
            x: latest.current.x,
            y: latest.current.y,
            scale: latest.current.scale,
            rotation: latest.current.rotation,
          });
        },
      }),
    [onSelect]
  );

  const stickerWidth = 140;

  return (
    <View
      style={[
        styles.wrap,
        {
          left: `${position.x * 100}%` as `${number}%`,
          top: `${position.y * 100}%` as `${number}%`,
          transform: [{ scale: size }, { rotate: `${angle}deg` }],
        },
      ]}
      {...dragPan.panHandlers}>
      <View style={[styles.sticker, selected && styles.stickerSelected]}>
        <Image
          source={{ uri: gifPreview(gif) }}
          style={{ width: stickerWidth, height: stickerWidth * 0.82 }}
          contentFit="contain"
          autoplay
          accessibilityLabel={gif.title || 'GIF sticker'}
        />
        <View style={styles.credit}>
          <Text style={styles.creditText}>GIPHY</Text>
        </View>
      </View>

      {selected ? (
        <>
          <Pressable
            onPress={onRemove}
            style={styles.remove}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Remove GIF">
            <Ionicons name="close" size={12} color="#FFFFFF" />
          </Pressable>
          <View style={styles.rotate} {...rotatePan.panHandlers}>
            <Ionicons name="refresh" size={12} color="#FFFFFF" />
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
    padding: 2,
  },
  sticker: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: GIPHY_COLORS.stickerBg,
  },
  stickerSelected: { borderWidth: 2, borderColor: GIPHY_COLORS.selected, borderRadius: 12 },
  credit: {
    position: 'absolute',
    left: 5,
    bottom: 5,
    backgroundColor: '#000000',
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  creditText: { color: '#FFFFFF', fontSize: 8, fontWeight: '800', letterSpacing: 0.3 },
  remove: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rotate: {
    position: 'absolute',
    bottom: -10,
    right: -8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: GIPHY_COLORS.selected,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
