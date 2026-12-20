/**
 * November 2026 navigation: a floating, blurred tab bar with 5 tabs.
 * Order: Home, Reels, DMs, Search, Profile. There is no + button here.
 */
import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { BlurView } from 'expo-blur';
import type { ComponentProps } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MainTabParamList } from '../navigation/types';
import { colors, radius } from '../theme';
import HomeScreen from '../screens/HomeScreen';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

const TAB_META: Record<keyof MainTabParamList, { label: string; icon: IoniconName; activeIcon: IoniconName }> = {
  Home: { label: 'Home', icon: 'home-outline', activeIcon: 'home' },
  Reels: { label: 'Reels', icon: 'play-circle-outline', activeIcon: 'play-circle' },
  Messages: { label: 'DMs', icon: 'paper-plane-outline', activeIcon: 'paper-plane' },
  Search: { label: 'Search', icon: 'search-outline', activeIcon: 'search' },
  Profile: { label: 'Profile', icon: 'person-circle-outline', activeIcon: 'person-circle' },
};

function FloatingTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(16, insets.bottom + 8);

  return (
    <View pointerEvents="box-none" style={[styles.barWrap, { bottom }]}>
      <View style={styles.bar}>
        <BlurView
          intensity={70}
          tint="dark"
          experimentalBlurMethod="dimezisBlurView"
          style={StyleSheet.absoluteFill}
        />
        <View pointerEvents="none" style={styles.barTint} />
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const meta = TAB_META[route.name as keyof MainTabParamList];
          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };
          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              onLongPress={() =>
                navigation.emit({ type: 'tabLongPress', target: route.key })
              }
              style={styles.tab}
              accessibilityRole="button"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={meta.label}>
              <Ionicons
                name={focused ? meta.activeIcon : meta.icon}
                size={23}
                color={focused ? colors.text : colors.secondary}
              />
              <Text style={[styles.tabLabel, focused ? styles.tabLabelActive : null]}>
                {meta.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Placeholder({ title, hint }: { title: string; hint: string }) {
  return (
    <View style={styles.placeholder}>
      <Text style={styles.placeholderTitle}>{title}</Text>
      <Text style={styles.placeholderHint}>{hint}</Text>
    </View>
  );
}

function ReelsScreen() {
  return <Placeholder title="Reels" hint="Reels you follow appear here." />;
}

function MessagesScreen() {
  return <Placeholder title="DMs" hint="Your messages appear here." />;
}

function SearchScreen() {
  return <Placeholder title="Search" hint="Find people, tags and places." />;
}

function ProfileScreen() {
  return <Placeholder title="Profile" hint="Your profile and posts appear here." />;
}

const Tab = createBottomTabNavigator<MainTabParamList>();

export function BottomTabNavigator() {
  return (
    <Tab.Navigator
      initialRouteName="Home"
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}>
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Reels" component={ReelsScreen} />
      <Tab.Screen name="Messages" component={MessagesScreen} />
      <Tab.Screen name="Search" component={SearchScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

export default BottomTabNavigator;

const styles = StyleSheet.create({
  barWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  bar: {
    flexDirection: 'row',
    width: '100%',
    height: 64,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: Platform.OS === 'android' ? 'rgba(10,10,10,0.9)' : 'rgba(10,10,10,0.55)',
    shadowColor: '#000000',
    shadowOpacity: 0.45,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
  barTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(8,8,8,0.5)',
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabLabel: {
    color: colors.secondary,
    fontSize: 10,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: colors.text,
    fontWeight: '800',
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 8,
    backgroundColor: colors.background,
  },
  placeholderTitle: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '800',
  },
  placeholderHint: {
    color: colors.secondary,
    fontSize: 14,
    textAlign: 'center',
  },
});
