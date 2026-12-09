import { useFonts, Roboto_500Medium } from '@expo-google-fonts/roboto';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { EsogramLogo } from '@/components/EsogramLogo';

export function SplashScreen() {
  const { width, height } = useWindowDimensions();
  const [fontsLoaded] = useFonts({ Roboto_500Medium });

  // Everything scales off a 375pt-wide reference so the lockup keeps its
  // proportions on small phones and tablets alike.
  const scale = Math.min(width / 375, 1.6);
  // Bigger than the login lockup, because the splash has the whole screen.
  const markSize = 132 * scale;
  const wordSize = 46 * scale;
  const taglineSize = 11.5 * scale;
  // Roboto once it is ready, otherwise the platform's weight so the tagline is
  // never rendered thin while the font loads.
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
          <EsogramLogo tone="light" markWidth={markSize} fontSize={wordSize} />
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
    alignItems: 'center',
  },
  tagline: {
    marginTop: 18,
    color: 'rgba(255,255,255,0.86)',
    textAlign: 'center',
  },
});
