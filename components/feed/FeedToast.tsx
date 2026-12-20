import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useRouter } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { useFeedStore } from '@/store/feedStore';

/**
 * One small pill above the tab bar for feed feedback: "Saved to Saved",
 * "Link copied", "Post hidden". Save feedback carries "View saved", so the
 * action has a next step instead of a dead end.
 */
export function FeedToast() {
  const theme = useTheme();
  const router = useRouter();
  const toast = useFeedStore((state) => state.toast);
  const clearToast = useFeedStore((state) => state.clearToast);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(clearToast, 2800);
    return () => clearTimeout(timer);
  }, [toast, clearToast]);

  if (!toast) return null;

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <View style={[styles.pill, { backgroundColor: theme.text }]}>
        <Text style={[styles.text, { color: theme.background }]} numberOfLines={2}>
          {toast.text}
        </Text>
        {toast.savedPostId ? (
          <Pressable
            onPress={() => {
              clearToast();
              router.push('/feed/saved');
            }}
            accessibilityRole="button"
            accessibilityLabel="View saved posts">
            <Text style={[styles.action, { color: theme.background }]}>View saved</Text>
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
    bottom: 84,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 22,
    paddingVertical: 11,
    paddingHorizontal: 18,
    maxWidth: 420,
  },
  text: {
    fontSize: 13,
    flexShrink: 1,
  },
  action: {
    fontSize: 13,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});
