/**
 * Esogram Create Flow - November 2026 (Edits v457.0).
 *
 * Root navigation:
 *   Main (floating tab bar: Home, Reels, DMs, Search, Profile)
 *   -> GalleryPicker (Trim on Import) -> Camera -> Editor (Export sheet)
 *
 * The repo's app.json entry is expo-router for the existing app. This file is
 * the standalone entry for the Create flow: run it with `expo start` after
 * pointing `main` at `expo/AppEntry` (or register these screens in your own
 * navigator).
 */
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BottomTabNavigator } from './src/components/BottomTabNavigator';
import type { RootStackParamList } from './src/navigation/types';
import CameraScreen from './src/screens/CameraScreen';
import CreatorStudio from './src/screens/CreatorStudio';
import GalleryPicker from './src/screens/GalleryPicker';
import { colors } from './src/theme';

const Stack = createNativeStackNavigator<RootStackParamList>();

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.background,
    text: colors.text,
    border: colors.border,
    notification: colors.primary,
  },
};

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaProvider>
        <BottomSheetModalProvider>
          <StatusBar style="light" />
          <NavigationContainer theme={navTheme}>
            <Stack.Navigator
              initialRouteName="Main"
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.background },
                animation: 'fade',
              }}>
              <Stack.Screen name="Main" component={BottomTabNavigator} />
              <Stack.Screen name="GalleryPicker" component={GalleryPicker} />
              <Stack.Screen
                name="Camera"
                component={CameraScreen}
                options={{ animation: 'slide_from_bottom' }}
              />
              <Stack.Screen name="Editor" component={CreatorStudio} />
            </Stack.Navigator>
          </NavigationContainer>
        </BottomSheetModalProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
