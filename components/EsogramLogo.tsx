import { Image, StyleSheet, Text, View } from 'react-native';

type Props = {
  markSize?: number;
  fontSize?: number;
};

export function EsogramLogo({ markSize = 28, fontSize = 24 }: Props) {
  return (
    <View style={styles.row}>
      <Image
        source={require('@/assets/images/esogram-mark.png')}
        style={{ width: markSize, height: markSize }}
        accessibilityIgnoresInvertColors
      />
      <Text style={[styles.wordmark, { fontSize }]}>Esogram</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  wordmark: {
    fontWeight: '800',
    letterSpacing: -0.6,
    color: '#0B0B12',
  },
});
