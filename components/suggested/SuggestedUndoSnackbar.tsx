/**
 * "Suggestion removed  Undo" for 3 seconds.
 *
 * The store keeps `lastDismissed`, so a second dismiss replaces the first and
 * the timer starts again. After 3 s the store forgets it; Undo puts the row
 * back immediately.
 */
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSuggestedPalette } from '@/lib/suggestedTheme';
import { useSuggestedStore } from '@/store/suggestedStore';

export function SuggestedUndoSnackbar() {
  const palette = useSuggestedPalette();
  const insets = useSafeAreaInsets();
  const last = useSuggestedStore((state) => state.lastDismissed);
  const undo = useSuggestedStore((state) => state.undoDismiss);
  const clear = useSuggestedStore((state) => state.clearLastDismissed);
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!last) {
      opacity.setValue(0);
      return;
    }
    Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }).start(() =>
        clear()
      );
    }, 3000);
    return () => clearTimeout(timer);
  }, [clear, last, opacity]);

  if (!last) return null;

  return (
    <Animated.View
      style={[
        styles.wrap,
        { backgroundColor: palette.snackbar, bottom: 18 + insets.bottom, opacity },
      ]}>
      <Text style={[styles.text, { color: palette.snackbarText }]} numberOfLines={1}>
        Suggestion removed
      </Text>
      <Pressable
        onPress={undo}
        accessibilityRole="button"
        accessibilityLabel="Undo suggestion removal"
        hitSlop={8}>
        <Text style={[styles.action, { color: palette.snackbarAction }]}>Undo</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    minHeight: 48,
    borderRadius: 8,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  text: { flex: 1, fontSize: 14, fontWeight: '500' },
  action: { fontSize: 14, fontWeight: '700' },
});
