/**
 * Global toast for a blocked restricted action.
 *
 * The warning haptic starts in the store; this component adds the horizontal
 * shake and the "Learn More" link. It sits above the tab bar on every screen.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSuspendedStore } from '@/store/suspendedStore';
import { SUSPENDED } from './ui';

export function RestrictedToast() {
  const toast = useSuspendedStore((state) => state.toast);
  const clear = useSuspendedStore((state) => state.clearToast);
  const insets = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(18)).current;
  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!toast) return;
    opacity.setValue(0);
    translateY.setValue(18);
    shake.setValue(0);

    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }),
      Animated.spring(translateY, {
        toValue: 0,
        friction: 8,
        tension: 90,
        useNativeDriver: true,
      }),
    ]).start();

    if (toast.tone === 'warning') {
      Animated.sequence([
        Animated.timing(shake, { toValue: -8, duration: 55, useNativeDriver: true }),
        Animated.timing(shake, { toValue: 8, duration: 55, useNativeDriver: true }),
        Animated.timing(shake, { toValue: -5, duration: 55, useNativeDriver: true }),
        Animated.timing(shake, { toValue: 5, duration: 55, useNativeDriver: true }),
        Animated.timing(shake, { toValue: 0, duration: 55, useNativeDriver: true }),
      ]).start();
    }

    const timer = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }).start(() => clear());
    }, 3800);
    return () => clearTimeout(timer);
  }, [clear, opacity, shake, toast, translateY]);

  if (!toast) return null;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        {
          bottom: Math.max(insets.bottom, 10) + 14,
          opacity,
          transform: [{ translateY }, { translateX: shake }],
        },
      ]}>
      <View style={[styles.toast, toast.tone === 'success' && styles.success]}>
        <Ionicons
          name={toast.tone === 'success' ? 'checkmark-circle' : 'alert-circle'}
          size={19}
          color="#FFFFFF"
        />
        <Text style={styles.text} numberOfLines={2}>
          {toast.message}
        </Text>
        {toast.tone === 'warning' ? (
          <Pressable
            onPress={() => {
              clear();
              router.push('/account/restricted' as never);
            }}
            accessibilityRole="link"
            accessibilityLabel="Learn more about this restriction"
            hitSlop={6}>
            <Text style={styles.link}>Learn More</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={clear}
          accessibilityRole="button"
          accessibilityLabel="Close message"
          hitSlop={6}>
          <Ionicons name="close" size={17} color="#FFFFFF" />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 60,
    alignItems: 'center',
  },
  toast: {
    width: '100%',
    maxWidth: 520,
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: SUSPENDED.toast,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  success: { backgroundColor: '#155E35' },
  text: { flex: 1, color: '#FFFFFF', fontSize: 13, lineHeight: 18, fontWeight: '500' },
  link: { color: '#FFD76A', fontSize: 12, fontWeight: '700' },
});
