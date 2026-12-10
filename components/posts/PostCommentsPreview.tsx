import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { FeedComment } from '@/lib/feed';
import { Icon } from '@/components/Icon';

type Props = {
  comments: FeedComment[];
  commentCount: number;
  likedIds: Record<string, boolean>;
  onOpenComments: () => void;
  onToggleCommentLike: (commentId: string) => void;
  onOpenProfile: (username: string) => void;
};

/**
 * "View all 128 comments", the two newest comments, and the add-comment row.
 *
 * The comments are grey and secondary: the photo and the caption stay the main
 * content. Each comment has its own small heart, as on Instagram.
 */
export function PostCommentsPreview({
  comments,
  commentCount,
  likedIds,
  onOpenComments,
  onToggleCommentLike,
  onOpenProfile,
}: Props) {
  const theme = useTheme();
  const shown = comments.slice(-2);
  const total = Math.max(commentCount, comments.length);

  return (
    <>
      {total > 0 ? (
        <Pressable onPress={onOpenComments} hitSlop={6} accessibilityRole="button">
          <Text style={[styles.viewAll, { color: theme.textMuted }]}>
            View all {total} comments
          </Text>
        </Pressable>
      ) : null}

      {shown.map((comment) => (
        <View key={comment.id} style={styles.commentRow}>
          <Text style={[styles.preview, { color: theme.textMuted }]} numberOfLines={2}>
            <Text
              style={[styles.previewUser, { color: theme.text }]}
              onPress={() => onOpenProfile(comment.username)}
              suppressHighlighting>
              {comment.username}{' '}
            </Text>
            {comment.text}
          </Text>
          <Pressable
            onPress={() => onToggleCommentLike(comment.id)}
            style={styles.heart}
            accessibilityRole="button"
            accessibilityLabel={likedIds[comment.id] ? 'Unlike comment' : 'Like comment'}>
            <Icon
              name={likedIds[comment.id] ? 'heart-filled' : 'heart'}
              size={13}
              color={likedIds[comment.id] ? theme.danger : theme.textMuted}
            />
          </Pressable>
        </View>
      ))}

      <Pressable
        style={styles.addRow}
        onPress={onOpenComments}
        accessibilityRole="button"
        accessibilityLabel="Add a comment">
        <View style={[styles.avatar, { backgroundColor: theme.skeleton }]} />
        <Text style={[styles.addComment, { color: theme.textMuted }]} numberOfLines={1}>
          Add a comment…
        </Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  viewAll: {
    fontSize: 14,
    paddingHorizontal: 12,
    marginTop: 5,
  },
  commentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 12,
    marginTop: 4,
  },
  preview: {
    flex: 1,
    fontSize: 14,
    lineHeight: 18,
  },
  previewUser: {
    fontWeight: '700',
  },
  heart: {
    width: 32,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    minHeight: 40,
    gap: 8,
  },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  addComment: {
    fontSize: 13,
  },
});
