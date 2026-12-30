import { Image, StyleSheet, Text, View } from 'react-native';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';

type Props = {
  /** Width of the orbit mark in pixels; the height follows its aspect. */
  markWidth?: number;
  fontSize?: number;
  tone?: 'dark' | 'light';
  /** The new logo: mark on top, wordmark below. */
  stacked?: boolean;
  /** Set false to show the orbit "e" mark alone (headers, compact bars). */
  showWordmark?: boolean;
  /** Align the mark with the word on the same baseline; the mark can be larger. */
  baseline?: boolean;
};

const MARKS = {
  dark: require('@/assets/images/logo-mark-black.png'),
  light: require('@/assets/images/logo-mark-white.png'),
};

const MARK_RATIO = 448 / 288;

/**
 * The Esogram lockup: the orbit "e" mark, then the rest of the word. The mark
 * is the first letter, so the word reads "sogram" beside it and the name shows
 * one e, not two.
 */
export function EsogramLogo({
  markWidth = 34,
  fontSize = 24,
  tone = 'dark',
  stacked = false,
  showWordmark = true,
  baseline = false,
}: Props) {
  const color = tone === 'light' ? '#FFFFFF' : '#0B0B12';
  // Poppins is the geometric sans of the brand wordmark. Until it is ready the
  // platform's bold keeps the lockup the right weight instead of rendering thin.
  const fontReady = useBrandFont();
  const wordFont = fontReady ? { fontFamily: BRAND_FONT } : { fontWeight: '700' as const };

  return (
    <View style={stacked ? styles.column : baseline ? styles.rowBaseline : styles.row}>
      <Image
        source={MARKS[tone]}
        style={{
          width: markWidth,
          height: markWidth / MARK_RATIO,
          marginBottom: baseline ? -Math.round(fontSize * 0.14) : 0,
        }}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
        accessibilityLabel="Esogram"
      />
      {showWordmark ? (
        <Text
          style={[
            styles.wordmark,
            {
              fontSize,
              color,
              letterSpacing: fontSize * -0.045,
              ...(baseline ? { lineHeight: fontSize } : null),
            },
            wordFont,
          ]}>
          sogram
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowBaseline: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 5,
  },
  column: {
    alignItems: 'center',
    gap: 10,
  },
  wordmark: {
    includeFontPadding: false,
  },
});
