import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { Icon, type IconName } from '@/components/Icon';
import { fetchSessionUser } from '@/lib/api';
import { toImageSource, type MediaSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { TOUCH_TARGET, useLayout } from '@/lib/layout';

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

export function BottomTabBar() {
  const router = useRouter();
  const pathname = usePathname();
  const theme = useTheme();
  const { safeBottom } = useLayout();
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
    <View
      style={[
        styles.bar,
        {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          // Stay above the gesture bar on every phone.
          paddingBottom: Math.max(safeBottom, 10),
        },
      ]}>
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
                  style={[
                    styles.profileAvatar,
                    { borderColor: active ? theme.text : theme.textMuted },
                    active ? styles.profileAvatarActive : null,
                  ]}
                />
              ) : (
                <View
                  style={[
                    styles.profileFallback,
                    {
                      backgroundColor: theme.skeleton,
                      borderColor: active ? theme.text : theme.textMuted,
                    },
                  ]}>
                  <Text style={[styles.profileInitial, { color: theme.textMuted }]}>?</Text>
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
              color={active ? theme.text : theme.textMuted}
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
