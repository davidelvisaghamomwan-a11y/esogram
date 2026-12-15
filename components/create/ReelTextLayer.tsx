/**
 * One text box on the reel preview.
 *
 * Drag it with one finger; the box is selected while it moves. The editor
 * shows its tools when the box is selected, so a tap selects and a drag moves.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import type { ReelTextOverlay } from '@/lib/reelText';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';

type Props = {
  overlay: ReelTextOverlay;
  /** Size of the preview, in points. */
  width: number;
  height: number;
  selected: boolean;
  onSelect: () => void;
  onChange: (position: { x: number; y: number }) => void;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function ReelTextLayer({ overlay, width, height, selected, onSelect, onChange }: Props) {
  const brandFontReady = useBrandFont();
  const [position, setPosition] = useState({ x: overlay.x, y: overlay.y });
  const origin = useRef({ x: overlay.x, y: overlay.y });
  const latest = useRef({ x: overlay.x, y: overlay.y });

  // A style change from the sheet must move the box at once.
  useEffect(() => {
    latest.current = { x: overlay.x, y: overlay.y };
    setPosition({ x: overlay.x, y: overlay.y });
  }, [overlay.x, overlay.y]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          origin.current = latest.current;
          onSelect();
        },
        onPanResponderMove: (_event, gesture) => {
          // Before the first layout the size is unknown; a move would jump.
          if (width < 2 || height < 2) return;
          const next = {
            x: clamp(origin.current.x + gesture.dx / Math.max(1, width), 0.08, 0.92),
            y: clamp(origin.current.y + gesture.dy / Math.max(1, height), 0.06, 0.94),
          };
          latest.current = next;
          setPosition(next);
        },
        onPanResponderRelease: () => onChange(latest.current),
        onPanResponderTerminate: () => onChange(latest.current),
      }),
    [height, onChange, onSelect, width]
  );

  const look =
    overlay.style === 'box'
      ? styles.box
      : overlay.style === 'glow'
        ? { textShadowColor: overlay.color, textShadowRadius: 14 }
        : overlay.style === 'shadow'
          ? { textShadowColor: '#000000', textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 1 }
          : { textShadowColor: 'rgba(0,0,0,0.55)', textShadowRadius: 6 };

  return (
    <View
      style={[
        styles.wrap,
        {
          left: `${position.x * 100}%` as `${number}%`,
          top: `${position.y * 100}%` as `${number}%`,
        },
        selected ? styles.wrapSelected : null,
      ]}
      {...pan.panHandlers}>
      <Text
        maxFontSizeMultiplier={1.4}
        style={[
          styles.text,
          brandFontReady ? styles.brandText : null,
          { color: overlay.color, fontSize: overlay.size },
          look,
        ]}>
        {overlay.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
    maxWidth: '90%',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: 8,
  },
  wrapSelected: { borderColor: 'rgba(255,255,255,0.9)', borderStyle: 'dashed' },
  text: { fontWeight: '800', textAlign: 'center' },
  // Uses the bundled Poppins file loaded by expo-font, like the Instagram-style
  // rounded display type in the reference editor.
  brandText: { fontFamily: BRAND_FONT, fontWeight: 'normal' },
  box: {
    backgroundColor: 'rgba(0,0,0,0.62)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    overflow: 'hidden',
  },
});
