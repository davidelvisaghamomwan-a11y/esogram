import { Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { useTheme } from '@/lib/theme';

type Props = {
  liked: boolean;
  saved: boolean;
  onLike: () => void;
  onComment: () => void;
  onShare: () => void;
  onSave: () => void;
};

/** Heart, comment and share on the left; bookmark on the right. */
export function PostActionBar({ liked, saved, onLike, onComment, onShare, onSave }: Props) {
  const theme = useTheme();

  return (
    <View style={styles.actions}>
      <Pressable
        onPress={onLike}
        style={styles.action}
        accessibilityRole="button"
        accessibilityLabel="Like"
        accessibilityState={{ selected: liked }}>
        <Icon
          name={liked ? 'heart-filled' : 'heart'}
          size={26}
          color={liked ? theme.danger : theme.text}
        />
      </Pressable>
      <Pressable
        onPress={onComment}
        style={styles.action}
        accessibilityRole="button"
        accessibilityLabel="Comments">
        <Icon name="comment" size={24} color={theme.text} />
      </Pressable>
      <Pressable
        onPress={onShare}
        style={styles.action}
        accessibilityRole="button"
        accessibilityLabel="Share">
        <Icon name="share" size={24} color={theme.text} />
      </Pressable>
      <View style={styles.spacer} />
      <Pressable
        onPress={onSave}
        style={styles.action}
        accessibilityRole="button"
        accessibilityLabel="Save"
        accessibilityState={{ selected: saved }}>
        <Icon name={saved ? 'bookmark-filled' : 'bookmark'} size={24} color={theme.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 6,
    paddingRight: 6,
    paddingTop: 2,
  },
  // Each icon sits in a 48 x 48 target so small screens are not a miss-tap.
  action: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spacer: {
    flex: 1,
  },
});
