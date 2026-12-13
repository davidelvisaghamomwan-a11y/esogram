/**
 * A two-colour fill drawn as slices, so no gradient library is needed.
 *
 * Used by the music, countdown and slider stickers. The slices are simple
 * Views, which every React Native platform paints the same way.
 */
import { StyleSheet, View } from 'react-native';

type Props = {
  from: string;
  to: string;
  /** 12 is enough for a small card; a big card can ask for more. */
  steps?: number;
  /** `row` runs left to right, `column` runs top to bottom. */
  direction?: 'row' | 'column';
};

/** Mixes two #RRGGBB colours; `amount` 0 gives the first one. */
export function mixColor(from: string, to: string, amount: number): string {
  const read = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const a = read(from);
  const b = read(to);
  const channel = (index: number) => Math.round(a[index] + (b[index] - a[index]) * amount);
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
}

export function GradientFill({ from, to, steps = 14, direction = 'row' }: Props) {
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, direction === 'row' ? styles.row : styles.column]}
    >
      {Array.from({ length: steps }).map((_, slice) => (
        <View
          key={`gradient-${slice}`}
          style={{ flex: 1, backgroundColor: mixColor(from, to, steps <= 1 ? 0 : slice / (steps - 1)) }}
        />
      ))}
    </View>
  );
}

/** One slice colour, for a small dot or a preview swatch. */
export function gradientSlice(from: string, to: string, index: number, steps = 14): string {
  return mixColor(from, to, steps <= 1 ? 0 : index / (steps - 1));
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  column: { flexDirection: 'column' },
});
