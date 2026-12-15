/**
 * The in-app banner for a notification that arrives while the app is open.
 *
 * It slides down from the top edge, shows the actor's avatar and the sentence,
 * and leaves on its own after four seconds. Tap it to open the destination;
 * swipe it up to dismiss. The store owns the payload, so the banner and the
 * badge can never disagree.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef } from 'react';
import { Animated, Image, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toImageSource } from '@/lib/feed';
import { type as typeStyles } from '@/lib/typography';
import { useNotificationStore } from '@/store/notificationStore';
import { go } from '@/utils/navigation';

export function NotificationToast() {
  const toast = useNotificationStore((state) => state.toast);
  const dismiss = useNotificationStore((state) => state.dismissToast);
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(-120)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 8,
        onPanResponderMove: (_, gesture) => {
          if (gesture.dy < 0) translateY.setValue(gesture.dy);
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy < -30) {
            Animated.timing(translateY, {
              toValue: -140,
              duration: 160,
              useNativeDriver: true,
            }).start(dismiss);
          } else {
            Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
          }
        },
      }),
    [dismiss, translateY]
  );

  useEffect(() => {
    if (!toast) return;
    translateY.setValue(-120);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, bounciness: 6 }),
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }),
    ]).start();
    const timer = setTimeout(() => {
      Animated.timing(translateY, {
        toValue: -140,
        duration: 200,
        useNativeDriver: true,
      }).start(dismiss);
    }, 4000);
    return () => clearTimeout(timer);
  }, [toast, translateY, opacity, dismiss]);

  if (!toast) return null;

  return (
    <Animated.View
      style={[
        styles.wrap,
        { top: insets.top + 6, transform: [{ translateY }], opacity },
      ]}
      {...pan.panHandlers}
      pointerEvents="box-none">
      <Pressable
        onPress={() => {
          dismiss();
          if (toast.route) go(toast.route);
        }}
        style={styles.toast}
        accessibilityRole="button"
        accessibilityLabel={`New notification: ${toast.text}`}>
        {toast.avatar ? (
          <Image source={toImageSource(toast.avatar)} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.fallback]}>
            <Ionicons name="heart" size={20} color="#FFFFFF" />
          </View>
        )}
        <View style={styles.textBlock}>
          <Text style={styles.text} numberOfLines={2}>
            {toast.text}
          </Text>
          <Text style={styles.hint}>Tap to open · swipe up to dismiss</Text>
        </View>
        <Ionicons name="chevron-up" size={16} color="#A8A8A8" />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 12, zIndex: 50 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    maxWidth: 520,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#262626',
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#3C3C3C' },
  fallback: { alignItems: 'center', justifyContent: 'center' },
  textBlock: { flex: 1 },
  text: { ...typeStyles.bodyStrong, color: '#FFFFFF', fontSize: 14 },
  hint: { ...typeStyles.caption, color: '#A8A8A8', fontSize: 11, marginTop: 2 },
});
