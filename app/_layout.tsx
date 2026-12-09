import { router, Stack } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Image, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as NativeSplash from "expo-splash-screen";
import { LanguageProvider } from "@/lib/i18n";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { SplashScreen } from "@/components/SplashScreen";
import { useBrandFont } from "@/lib/brandFont";

// Keep the native splash up until the branded one is mounted, so there is no
// white flash between them.
NativeSplash.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const theme = useTheme();
  const [splashVisible, setSplashVisible] = useState(true);
  const [fontDeadline, setFontDeadline] = useState(false);
  const opacity = useRef(new Animated.Value(1)).current;
  const brandFontReady = useBrandFont();

  // The branded splash waits for the wordmark font, so "esogram" never shows in
  // the system font first. A deadline keeps startup moving if the font fails.
  const splashReady = brandFontReady || fontDeadline;

  useEffect(() => {
    const timer = setTimeout(() => setFontDeadline(true), 3000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!splashReady) return;
    // The native splash stays up until the branded one can draw itself.
    NativeSplash.hideAsync().catch(() => {});
    const timer = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 420,
        useNativeDriver: true,
      }).start(() => setSplashVisible(false));
    }, 1400);
    return () => clearTimeout(timer);
  }, [splashReady, opacity]);

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      {/* Dark backgrounds get light icons, light backgrounds get dark icons. */}
      <StatusBar style={theme.isDark ? "light" : "dark"} animated />
      <Stack
        screenOptions={{
          headerShown: false,
          headerShadowVisible: false,
          title: "",
          contentStyle: { backgroundColor: theme.background },
          headerLeft: () => (
            <Pressable
              onPress={() => router.back()}
              style={styles.headerButton}
              accessibilityRole="button"
              accessibilityLabel="Back">
              <Image
                source={require('@/assets/images/arrow-left.png')}
                style={{ width: 24, height: 24, resizeMode: 'contain', tintColor: theme.text }}
              />
            </Pressable>
          ),
        }}
      />
      {splashVisible && splashReady && (
        <Animated.View
          style={[StyleSheet.absoluteFill, { opacity }]}
          pointerEvents="none">
          <SplashScreen />
        </Animated.View>
      )}
    </View>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <SafeAreaProvider>
        <LanguageProvider>
          <RootNavigator />
        </LanguageProvider>
      </SafeAreaProvider>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
});
