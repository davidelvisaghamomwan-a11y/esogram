import { Image, Pressable, StyleSheet, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { Icon, type IconName } from '@/components/Icon';

type TabRoute = '/home' | '/search' | '/upload' | '/explore' | '/profile';

type Tab = {
  key: string;
  route: TabRoute;
  icon: IconName;
  activeIcon: IconName;
};

const TABS: Tab[] = [
  { key: 'home', route: '/home', icon: 'home', activeIcon: 'home-filled' },
  { key: 'search', route: '/search', icon: 'search', activeIcon: 'search' },
  { key: 'create', route: '/upload', icon: 'create', activeIcon: 'create-filled' },
  { key: 'reels', route: '/explore', icon: 'reels', activeIcon: 'reels-filled' },
  { key: 'profile', route: '/profile', icon: 'home', activeIcon: 'home' },
];

const ACTIVE = '#FFFFFF';
const IDLE = '#8E8E8E';

export function BottomTabBar() {
  const router = useRouter();
  const pathname = usePathname();

  return (
    <View style={styles.bar}>
      {TABS.map((tab) => {
        // /home is active for /home only; the other tabs match their own route.
        const active = pathname === tab.route;
        if (tab.key === 'profile') {
          return (
            <Pressable
              key={tab.key}
              style={styles.tab}
              onPress={() => router.navigate(tab.route)}
              accessibilityRole="button"
              accessibilityLabel="Profile">
              <Image
                source={require('@/assets/images/profile1.jpg')}
                style={[styles.profileAvatar, active ? styles.profileAvatarActive : null]}
              />
            </Pressable>
          );
        }
        return (
          <Pressable
            key={tab.key}
            style={styles.tab}
            onPress={() => router.navigate(tab.route)}
            accessibilityRole="button"
            accessibilityLabel={tab.key}>
            <Icon name={active ? tab.activeIcon : tab.icon} size={25} color={active ? ACTIVE : IDLE} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#000000',
    borderTopWidth: 1,
    borderTopColor: '#262626',
    paddingTop: 10,
    paddingBottom: 14,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#8E8E8E',
  },
  profileAvatarActive: {
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});
