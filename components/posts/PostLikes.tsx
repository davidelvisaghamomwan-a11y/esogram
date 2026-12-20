import { StyleSheet, Text } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import { fonts2026 } from '@/src/theme/fonts2026';
import { useSettingsStore } from '@/store/settingsStore';

type Props = {
  count: number;
  likedBy?: string;
  onPress: () => void;
};

/**
 * "1,284 likes" in 14 px bold, or "Be the first to like this" at zero.
 * The whole line opens the likes list, as it does on Instagram.
 */
export function PostLikes({ count, likedBy, onPress }: Props) {
  const theme = useTheme();
  const hideCounts = useSettingsStore((state) => state.hideLikeCounts);

  if (hideCounts) {
    if (!likedBy) return null;
    return (
      <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel="Likes">
        <Text style={[styles.likes, { color: theme.text }]}>Liked by {likedBy}</Text>
      </Pressable>
    );
  }

  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel="Likes">
      <Text style={[styles.likes, { color: theme.text }]}>
        {count > 0 ? (
          <>
            {count.toLocaleString('en-US')} {count === 1 ? 'like' : 'likes'}
          </>
        ) : (
          'Be the first to like this'
        )}
        {count > 0 && likedBy ? (
          <Text style={{ color: theme.textMuted }}>{`  Liked by ${likedBy}`}</Text>
        ) : null}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  likes: {
    fontFamily: fonts2026.sansSemiBold,
    fontSize: 14,
    paddingHorizontal: 12,
    marginTop: 2,
  },
});
