import { useFonts, Roboto_500Medium, Roboto_700Bold } from '@expo-google-fonts/roboto';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

export function SplashScreen() {
  const { width, height } = useWindowDimensions();
  const [fontsLoaded] = useFonts({ Roboto_500Medium, Roboto_700Bold });

  // Everything scales off a 375pt-wide reference so the lockup keeps its
  // proportions on small phones and tablets alike.
  const scale = Math.min(width / 375, 1.6);
  const markSize = 104 * scale;
  const wordSize = 52 * scale;
  const taglineSize = 11.5 * scale;
  // Roboto once it is ready, otherwise the platform's bold so the wordmark is
  // never rendered thin while the font loads.
  const bold = fontsLoaded ? { fontFamily: 'Roboto_700Bold' } : { fontWeight: '700' as const };
  const medium = fontsLoaded ? { fontFamily: 'Roboto_500Medium' } : { fontWeight: '500' as const };

  return (
    <View style={styles.container} testID="esogram-splash">
      <Image
        source={require('@/assets/images/splash-background.png')}
        style={[styles.backdrop, { width, height }]}
        resizeMode="cover"
      />
      <View style={styles.content}>
        <View style={styles.lockup}>
          <Image
            source={require('@/assets/images/esogram-orbit.png')}
            style={{ width: markSize, height: markSize }}
            accessibilityIgnoresInvertColors
          />
          <Text
            style={[
              styles.wordmark,
              { fontSize: wordSize, marginLeft: 2 * scale },
              bold,
            ]}>
            esogram
          </Text>
        </View>
        <Text
          style={[
            styles.tagline,
            { fontSize: taglineSize, letterSpacing: 5 * scale },
            medium,
          ]}>
          Connect • Share • Belong
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#07060E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  content: {
    alignItems: 'center',
  },
  lockup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  wordmark: {
    color: '#FFFFFF',
    letterSpacing: -2.4,
  },
  tagline: {
    marginTop: 18,
    color: 'rgba(255,255,255,0.86)',
    textAlign: 'center',
  },
});
