import { Stack } from 'expo-router';

/**
 * Route group for the tab-shaped part of the app. A Stack keeps `/profile` a
 * normal route that Back can leave, without mounting a second tab bar next to
 * the existing `components/BottomTabBar`.
 */
export default function TabsLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
