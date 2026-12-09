import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useRouter } from 'expo-router';
import { Icon, type IconName } from '@/components/Icon';
import { fetchSessionUser } from '@/lib/api';
import { toImageSource, type MediaSource } from '@/lib/feed';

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
  const insets = useSafeAreaInsets();
  const [avatar, setAvatar] = useState<MediaSource | null>(null);

  // The avatar comes from the signed-in profile, never from a bundled photo.
  useEffect(() => {
    let alive = true;
    fetchSessionUser()
      .then((user) => {
        if (alive) setAvatar(user?.avatar ?? null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pathname]);

  const avatarSource = toImageSource(avatar);

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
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
              {avatarSource ? (
                <Image
                  source={avatarSource}
                  style={[styles.profileAvatar, active ? styles.profileAvatarActive : null]}
                />
              ) : (
                <View
                  style={[styles.profileFallback, active ? styles.profileAvatarActive : null]}>
                  <Text style={styles.profileInitial}>?</Text>
                </View>
              )}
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
  profileFallback: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#8E8E8E',
    backgroundColor: '#1A1A1A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileInitial: {
    color: '#8E8E8E',
    fontSize: 13,
    fontWeight: '700',
  },
});
