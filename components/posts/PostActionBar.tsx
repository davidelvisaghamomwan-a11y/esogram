import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { LIKED, TEXT } from './theme';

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
  return (
    <View style={styles.actions}>
      <TouchableOpacity
        onPress={onLike}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Like"
        accessibilityState={{ selected: liked }}>
        <Icon name={liked ? 'heart-filled' : 'heart'} size={26} color={liked ? LIKED : TEXT} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={onComment}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Comments">
        <Icon name="comment" size={24} color={TEXT} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={onShare}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Share">
        <Icon name="share" size={24} color={TEXT} />
      </TouchableOpacity>
      <View style={styles.spacer} />
      <TouchableOpacity
        onPress={onSave}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Save"
        accessibilityState={{ selected: saved }}>
        <Icon name={saved ? 'bookmark-filled' : 'bookmark'} size={24} color={TEXT} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
  },
  spacer: {
    flex: 1,
  },
});
