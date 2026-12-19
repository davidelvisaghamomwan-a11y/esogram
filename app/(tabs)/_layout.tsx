/**
 * Bottom tabs — Home, Explore, Reels, Profile, with Create in the middle.
 *
 * Expo Router's Tabs owns the four routes in this group. A route group does not
 * change a URL, so the tabs stay at the paths the rest of the app and the deep
 * links already use:
 *
 *   /home        app/(tabs)/home.jsx      (also /feed, which redirects here)
 *   /explore     app/(tabs)/explore.tsx
 *   /reels       app/(tabs)/reels.tsx
 *   /profile     app/(tabs)/profile.tsx
 *
 * `components/BottomTabBar.tsx` draws the bar. It is not the default bar because
 * the centre button is an action (opens the camera), not a tab, and the badge,
 * avatar ring and long-press sheets live in one place.
 *
 * What is NOT here, on purpose:
 *   - Notifications: /notifications is a stack screen, so the bar hides.
 *   - Create steps: /create/* and /live/* are stack screens, bar hidden.
 *   - Stories, chats and the full-screen reel player: /story/*, /direct/*,
 *     /reel/:id are stack screens, bar hidden.
 *
 * Deep links that land on a tab:
 *   esogram://feed, esogram://home      /home
 *   esogram://explore                      /explore
 *   esogram://reels                        /reels
 *   esogram://profile                      /profile
 *   esogram://profile/alex_travels         /profile/alex_travels (stack)
 *   esogram://create/post                  /create/post (bar hidden)
 *
 * A link to /post/123 or /direct/t/123 opens over the Home tab through the root
 * stack, so Back returns to the tab root, not to another tab.
 */
import { Tabs } from 'expo-router';
import { Platform } from 'react-native';
import { BottomTabBar } from '@/components/BottomTabBar';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { WEB_NAV_BREAKPOINT } from '@/lib/layout';
import { useLayoutDimensions } from '@/lib/layoutViewport';

export default function TabsLayout() {
  const { width } = useLayoutDimensions();
  const desktopWeb = Platform.OS === 'web' && width >= WEB_NAV_BREAKPOINT;
  return (
    <Tabs
      initialRouteName="home"
      screenOptions={{ headerShown: false, tabBarPosition: desktopWeb ? 'left' : 'bottom' }}
      // One custom bar for every tab: same order, same badges, same sheets.
      tabBar={(props) => <BottomTabBar {...props} />}>
      <Tabs.Screen name="home" options={{ title: 'Home' }} />
      <Tabs.Screen name="explore" options={{ title: 'Explore' }} />
      <Tabs.Screen name="reels" options={{ title: 'Reels' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
