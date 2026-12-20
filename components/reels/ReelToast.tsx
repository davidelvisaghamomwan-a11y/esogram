/**
 * One short message over the Reels player: "Link copied", "Saved to Saved".
 * It sits above the translucent tab bar, so neither is covered.
 */
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { go } from '@/utils/navigation';
import { useReelsStore } from '@/store/reelsStore';

export function ReelToast() {
  const toast = useReelsStore((state) => state.toast);
  const clearToast = useReelsStore((state) => state.clearToast);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => clearToast(), 2600);
    return () => clearTimeout(timer);
  }, [toast, clearToast]);

  if (!toast) return null;

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <View style={styles.pill}>
        <Text style={styles.text} numberOfLines={2}>
          {toast.text}
        </Text>
        {toast.savedReelId ? (
          <Pressable
            onPress={() => {
              clearToast();
              go('/reels/saved');
            }}
            accessibilityRole="button"
            accessibilityLabel="View saved reels">
            <Text style={styles.action}>View saved</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 96,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 22,
    paddingVertical: 10,
    paddingHorizontal: 18,
    backgroundColor: '#FFFFFF',
    maxWidth: 420,
  },
  text: { color: '#000000', fontSize: 13, flexShrink: 1 },
  action: { color: '#000000', fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' },
});
