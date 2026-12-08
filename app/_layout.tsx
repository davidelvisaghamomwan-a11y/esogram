import { router, Stack } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, Image, StyleSheet, View } from "react-native";
import * as NativeSplash from "expo-splash-screen";
import { LanguageProvider } from "@/lib/i18n";
import { SplashScreen } from "@/components/SplashScreen";

// Keep the native splash up until the branded one is mounted, so there is no
// white flash between them.
NativeSplash.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [splashVisible, setSplashVisible] = useState(true);
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    NativeSplash.hideAsync().catch(() => {});
    const timer = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 420,
        useNativeDriver: true,
      }).start(() => setSplashVisible(false));
    }, 1600);
    return () => clearTimeout(timer);
  }, [opacity]);

  return (
    <LanguageProvider>
      <View style={styles.root}>
        <Stack
      screenOptions={{
        headerShown: false, 
        headerShadowVisible:false,  
        title: "",           
        headerLeft: () => (
          <Pressable onPress={() => router.back()}>
           <Image source={require('@/assets/images/arrow-left.png')}
           style = {{ width: 24, height: 24, resizeMode: 'contain'}}/>
          </Pressable>
        ),
            }}
      />
        {splashVisible && (
          <Animated.View
            style={[StyleSheet.absoluteFill, { opacity }]}
            pointerEvents="none">
            <SplashScreen />
          </Animated.View>
        )}
      </View>
    </LanguageProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#07060E',
  },
});
