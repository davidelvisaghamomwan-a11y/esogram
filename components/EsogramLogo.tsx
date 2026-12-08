import { Image, StyleSheet, Text, View } from 'react-native';

type Props = {
  markSize?: number;
  fontSize?: number;
};

export function EsogramLogo({ markSize = 34, fontSize = 24 }: Props) {
  return (
    <View style={styles.row}>
      <Image
        source={require('@/assets/images/esogram-orbit.png')}
        style={{ width: markSize, height: markSize }}
        accessibilityIgnoresInvertColors
      />
      <Text style={[styles.wordmark, { fontSize }]}>esogram</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  wordmark: {
    fontWeight: '800',
    letterSpacing: -1.2,
    color: '#0B0B12',
  },
});
