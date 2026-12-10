/**
 * A 21 × 21 block pattern that reads as a QR code.
 *
 * The demo has no real authenticator secret, so the block is drawn from the
 * secret string with three finder squares. It never scans; the secret below it
 * is the value a code would be made from.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

const SIZE = 21;
const CELL = 6;

export function QrBlock({ seed }: { seed: string }) {
  const cells = useMemo(() => {
    let state = 7;
    for (let index = 0; index < seed.length; index += 1) {
      state = (state * 31 + seed.charCodeAt(index)) % 100000;
    }
    const out: boolean[] = [];
    for (let index = 0; index < SIZE * SIZE; index += 1) {
      state = (state * 1103515245 + 12345) % 2147483648;
      out.push(state % 100 < 48);
    }
    // Three finder squares, so it reads as a QR block.
    for (let y = 0; y < 7; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        const edge = x === 0 || y === 0 || x === 6 || y === 6;
        const center = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        if (edge || center) {
          out[y * SIZE + x] = true;
          out[y * SIZE + (SIZE - 1 - x)] = true;
          out[(SIZE - 1 - y) * SIZE + x] = true;
        }
      }
    }
    return out;
  }, [seed]);

  return (
    <View style={styles.qr} accessibilityLabel="Authenticator QR code">
      {cells.map((on, index) => (
        <View
          key={index}
          style={{ width: CELL, height: CELL, backgroundColor: on ? '#000000' : '#FFFFFF' }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  qr: {
    width: SIZE * CELL + 8,
    height: SIZE * CELL + 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 4,
    backgroundColor: '#FFFFFF',
  },
});
