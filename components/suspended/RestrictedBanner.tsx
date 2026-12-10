/**
 * Yellow restriction banner for the feed and profile.
 *
 * It slides down once, stays 48 pixels tall and can be dismissed for today.
 * An active account with an open warning gets the same banner without any
 * blocked actions. The banner never appears for a deep-link preview.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';
import { formatShortDate } from '@/data/mockSuspended';
import { useSuspendedStore } from '@/store/suspendedStore';
import { SUSPENDED } from './ui';

function todayKey(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

export function RestrictedBanner() {
  const status = useSuspendedStore((state) => state.status);
  const info = useSuspendedStore((state) => state.restrictedInfo);
  const preview = useSuspendedStore((state) => state.preview);
  const dismissedOn = useSuspendedStore((state) => state.bannerDismissedOn);
  const dismiss = useSuspendedStore((state) => state.dismissBannerForToday);
  const warning = useSuspendedStore((state) =>
    [...state.violations]
      .filter((violation) => violation.actionTaken === 'warning')
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .find((violation) => {
        const age = Date.now() - new Date(violation.date).getTime();
        return age >= 0 && age <= 30 * 24 * 60 * 60 * 1000;
      })
  );
  const slide = useRef(new Animated.Value(-64)).current;

  const dismissed = dismissedOn === todayKey();
  const restrictionVisible =
    status === 'restricted' && Boolean(info) && !preview && !dismissed;
  const warningVisible = status === 'active' && Boolean(warning) && !preview && !dismissed;
  const visible = restrictionVisible || warningVisible;

  useEffect(() => {
    if (!visible) return;
    slide.setValue(-64);
    Animated.spring(slide, {
      toValue: 0,
      friction: 9,
      tension: 80,
      useNativeDriver: true,
    }).start();
  }, [slide, visible]);

  if (!visible) return null;

  return (
    <Animated.View
      style={[
        styles.banner,
        {
          transform: [{ translateY: slide }],
        },
      ]}
      accessibilityRole="alert">
      <Ionicons name="warning" size={18} color={SUSPENDED.yellowText} />
      <Text style={styles.text} numberOfLines={2}>
        {warningVisible && warning ? (
          <>
            You received a warning for {warning.reason}. Your account still works normally.
          </>
        ) : (
          <>
            Your account is restricted. You can&apos;t post or comment until{' '}
            {formatShortDate(info?.restrictedUntil)}.
          </>
        )}
      </Text>
      <Pressable
        onPress={() =>
          router.push(warningVisible ? ('/settings/account-status' as never) : ('/account/restricted' as never))
        }
        accessibilityRole="link"
        accessibilityLabel={
          warningVisible ? 'Learn more about this warning' : 'Learn more about the restriction'
        }
        hitSlop={8}>
        <Text style={styles.link}>Learn More</Text>
      </Pressable>
      <Pressable
        onPress={() => void dismiss()}
        accessibilityRole="button"
        accessibilityLabel="Dismiss for today"
        hitSlop={8}
        style={styles.close}>
        <Ionicons name="close" size={17} color={SUSPENDED.yellowText} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    minHeight: 48,
    backgroundColor: SUSPENDED.yellowBg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F0D98A',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    zIndex: 20,
  },
  text: {
    flex: 1,
    color: SUSPENDED.yellowText,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  link: {
    color: '#6B4B00',
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  close: {
    width: 26,
    height: 32,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
});
