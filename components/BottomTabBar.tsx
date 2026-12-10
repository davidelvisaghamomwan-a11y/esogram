import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { Icon, type IconName } from '@/components/Icon';
import { fetchSessionUser } from '@/lib/api';
import { toImageSource, type MediaSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { TOUCH_TARGET, useLayout } from '@/lib/layout';

type TabRoute = '/home' | '/explore' | '/upload' | '/reels' | '/profile';

type Tab = {
  key: string;
  route: TabRoute;
  icon: IconName;
  activeIcon: IconName;
};

const TABS: Tab[] = [
  { key: 'home', route: '/home', icon: 'home', activeIcon: 'home-filled' },
  // The magnifier opens Explore: search is how discovery starts.
  { key: 'search', route: '/explore', icon: 'search', activeIcon: 'search' },
  { key: 'create', route: '/upload', icon: 'create', activeIcon: 'create-filled' },
  { key: 'reels', route: '/reels', icon: 'reels', activeIcon: 'reels-filled' },
  { key: 'profile', route: '/profile', icon: 'home', activeIcon: 'home' },
];

export function BottomTabBar({ translucent = false }: { translucent?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const [avatar, setAvatar] = useState<MediaSource | null>(null);

  // Over the Reels video the bar is see-through and light-on-dark, so the
  // player still reads as full screen. Everywhere else it uses the theme.
  const barColor = translucent ? 'rgba(0, 0, 0, 0.45)' : theme.surface;
  const borderColor = translucent ? 'transparent' : theme.border;
  const idleColor = translucent ? '#D3D3D3' : theme.textMuted;
  const activeColor = translucent ? '#FFFFFF' : theme.text;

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
    <View
      style={[
        styles.bar,
        {
          backgroundColor: barColor,
          borderTopColor: borderColor,
          // Stay above the gesture bar on every phone.
          paddingBottom: Math.max(safeBottom, 10),
        },
      ]}>
      {TABS.map((tab) => {
        // /home is active for /home only; a player opened from a reel keeps
        // the Reels tab lit.
        const active =
          pathname === tab.route ||
          (tab.key === 'reels' && pathname.startsWith('/reel')) ||
          (tab.key === 'search' && pathname.startsWith('/explore'));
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
                  style={[
                    styles.profileAvatar,
                    { borderColor: active ? activeColor : idleColor },
                    active ? styles.profileAvatarActive : null,
                  ]}
                />
              ) : (
                <View
                  style={[
                    styles.profileFallback,
                    {
                      backgroundColor: translucent ? '#262626' : theme.skeleton,
                      borderColor: active ? activeColor : idleColor,
                    },
                  ]}>
                  <Text style={[styles.profileInitial, { color: idleColor }]}>?</Text>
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
            <Icon
              name={active ? tab.activeIcon : tab.icon}
              size={25}
              color={active ? activeColor : idleColor}
            />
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
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
  },
  tab: {
    flex: 1,
    minHeight: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
  },
  profileAvatarActive: {
    borderWidth: 2,
  },
  profileFallback: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileInitial: {
    fontSize: 13,
    fontWeight: '700',
  },
});
