import { useFonts } from 'expo-font';
import { fonts2026, fonts2026Assets } from '@/src/theme/fonts2026';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { EsogramLogo } from '@/components/EsogramLogo';
import { useTheme } from '@/lib/theme';

export function SplashScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const [fontsLoaded] = useFonts(fonts2026Assets);

  // Everything scales off a 375pt-wide reference so the lockup keeps its
  // proportions on small phones and tablets alike.
  const scale = Math.min(width / 375, 1.6);
  // Bigger than the login lockup, because the splash has the whole screen.
  const markSize = 132 * scale;
  const wordSize = 46 * scale;
  const taglineSize = 11.5 * scale;
  // Roboto once it is ready, otherwise the platform's weight so the tagline is
  // never rendered thin while the font loads.
  const medium = fontsLoaded ? { fontFamily: fonts2026.sansMedium } : { fontWeight: '500' as const };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]} testID="esogram-splash">
      <View style={styles.content}>
        <View style={styles.lockup}>
          <EsogramLogo tone={theme.isDark ? 'light' : 'dark'} markWidth={markSize} fontSize={wordSize} />
        </View>
        <Text
          style={[
            styles.tagline,
            { fontSize: taglineSize, letterSpacing: 5 * scale, color: theme.textMuted },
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    alignItems: 'center',
  },
  lockup: {
    alignItems: 'center',
  },
  tagline: {
    marginTop: 18,
    textAlign: 'center',
  },
});
