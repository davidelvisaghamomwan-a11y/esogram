import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useRouter } from 'expo-router';
import { Icon } from '@/components/Icon';
import { EsogramLogo } from '@/components/EsogramLogo';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useDmStore } from '@/store/dmStore';
import { useUnreadNotifications } from '@/store/notificationStore';

/**
 * The sticky feed header.
 *
 * The logo names the app once, then the heart opens Activity and the paper
 * plane opens Direct. Two red badges show unread activity and unread messages;
 * nothing else sits here, so the photos get the attention.
 */
export function FeedHeader() {
  const theme = useTheme();
  const router = useRouter();
  const { gutter } = useLayout();

  // Both counts come from stores, so a read message or a new comment changes
  // the badge on the very next render.
  // Requests that are not visible (spam, hidden) add no badge: the filter keeps
  // them silent, exactly like Instagram.
  const unreadMessages = useDmStore((state) =>
    state.threads.reduce((total, thread) => {
      if (thread.archived || thread.hiddenRequest || thread.spam) return total;
      // Muted chats count inside the inbox, not on the app icon: the grey count
      // is the whole point of muting.
      if (thread.muted) return total;
      return total + Math.max(0, thread.unread ?? 0);
    }, 0)
  );
  // The heart carries the real notification badge. It pops once on a change.
  const activityCount = useUnreadNotifications();
  const badgeScale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (activityCount === 0) return;
    Animated.sequence([
      Animated.timing(badgeScale, { toValue: 1.3, duration: 120, useNativeDriver: true }),
      Animated.spring(badgeScale, { toValue: 1, useNativeDriver: true, bounciness: 8 }),
    ]).start();
  }, [activityCount, badgeScale]);

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: theme.background,
          borderBottomColor: theme.border,
          paddingHorizontal: gutter,
        },
      ]}>
      <View style={styles.brand}>
        <EsogramLogo
          tone={theme.isDark ? 'light' : 'dark'}
          markWidth={44}
          fontSize={22}
          showWordmark={false}
        />
      </View>
      <View style={styles.actions}>
        <Pressable
          onPress={() => router.push('/notifications')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={`Activity, ${activityCount} new`}>
          <Icon name="heart" size={25} color={theme.text} />
          {activityCount > 0 ? (
            <Animated.View
              style={[styles.badge, { borderColor: theme.background, transform: [{ scale: badgeScale }] }]}>
              <Text style={styles.badgeText}>{activityCount > 9 ? '9+' : activityCount}</Text>
            </Animated.View>
          ) : null}
        </Pressable>
        <Pressable
          onPress={() => router.push('/direct/inbox')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={`Messages, ${unreadMessages} unread`}>
          <Icon name="share" size={24} color={theme.text} />
          {unreadMessages > 0 ? (
            <View style={[styles.badge, { borderColor: theme.background }]}>
              <Text style={styles.badgeText}>{unreadMessages > 9 ? '9+' : unreadMessages}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 5,
    right: 4,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 3,
    backgroundColor: '#FF3040',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
});
