/**
 * Reels scrims.
 *
 * Instagram draws a gradient over the video so white text stays readable on any
 * frame: black at the bottom, transparent going up, and a lighter one at the
 * top behind the title.
 *
 * Native uses one view with a real `linear-gradient` (React Native 0.81, new
 * architecture). The web renderer has no gradient style, so the browser build
 * draws the same gradient as stacked bands instead.
 */
import { Platform, StyleSheet, View } from 'react-native';

const BANDS = 64;

type Props = {
  /** Which screen edge the scrim is darkest at. */
  edge: 'top' | 'bottom';
  /** Height in pixels. */
  height: number;
  /** Opacity of the darkest band (0 - 1). */
  maxOpacity: number;
};

export function ReelScrim({ edge, height, maxOpacity }: Props) {
  const position = edge === 'top' ? { top: 0 } : { bottom: 0 };

  if (Platform.OS !== 'web') {
    // Dark on the edge the scrim belongs to, clear at the other end.
    const direction = edge === 'bottom' ? 'to top' : 'to bottom';
    return (
      <View
        pointerEvents="none"
        style={[
          styles.base,
          position,
          {
            height,
            experimental_backgroundImage: `linear-gradient(${direction}, rgba(0,0,0,${maxOpacity}) 0%, rgba(0,0,0,0) 100%)`,
          },
        ]}
      />
    );
  }

  return (
    <View pointerEvents="none" style={[styles.base, position, { height }]}>
      {Array.from({ length: BANDS }, (_, index) => {
        // The darkest band sits on the edge the scrim belongs to; the first
        // band is almost clear, so there is no visible seam.
        const fromEdge = edge === 'bottom' ? index + 1 : BANDS - index;
        const opacity = (maxOpacity * fromEdge) / BANDS;
        return (
          <View
            key={`band-${index}`}
            style={{ flex: 1, backgroundColor: `rgba(0,0,0,${opacity.toFixed(3)})` }}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    position: 'absolute',
    left: 0,
    right: 0,
    // The scrim sits under every control, so taps pass through to the video.
    zIndex: 1,
  },
});
