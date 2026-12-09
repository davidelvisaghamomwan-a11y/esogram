import { Image, StyleSheet, Text, View } from 'react-native';

type Props = {
  /** Width of the orbit mark in pixels; the height follows its aspect. */
  markWidth?: number;
  fontSize?: number;
  tone?: 'dark' | 'light';
  /** The new logo: mark on top, wordmark below. */
  stacked?: boolean;
};

const MARKS = {
  dark: require('@/assets/images/logo-mark-black.png'),
  light: require('@/assets/images/logo-mark-white.png'),
};

const MARK_RATIO = 434 / 283;

/** The Esogram lockup: orbit "e" mark and the lowercase wordmark. */
export function EsogramLogo({
  markWidth = 34,
  fontSize = 24,
  tone = 'dark',
  stacked = false,
}: Props) {
  const color = tone === 'light' ? '#FFFFFF' : '#0B0B12';

  return (
    <View style={stacked ? styles.column : styles.row}>
      <Image
        source={MARKS[tone]}
        style={{ width: markWidth, height: markWidth / MARK_RATIO }}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
        accessibilityLabel="Esogram"
      />
      <Text style={[styles.wordmark, { fontSize, color }]}>esogram</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  column: {
    alignItems: 'center',
    gap: 10,
  },
  wordmark: {
    fontWeight: '800',
    letterSpacing: -1.2,
  },
});
