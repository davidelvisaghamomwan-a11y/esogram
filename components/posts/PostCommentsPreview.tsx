import { Pressable, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Avatar } from '@/components/Avatar';
import type { FeedComment } from '@/lib/feed';
import { useTheme } from '@/lib/theme';

type Props = {
  comments: FeedComment[];
  viewAllLabel: string;
  commentsLabel: string;
  addCommentLabel: string;
  onOpenComments: () => void;
};

/** "View all 48 comments", the latest comment, and the add-comment row. */
export function PostCommentsPreview({
  comments,
  viewAllLabel,
  commentsLabel,
  addCommentLabel,
  onOpenComments,
}: Props) {
  const theme = useTheme();
  const latest = comments[comments.length - 1];

  return (
    <>
      {comments.length > 0 ? (
        <TouchableOpacity onPress={onOpenComments} hitSlop={6}>
          <Text style={[styles.viewAll, { color: theme.textMuted }]}>
            {viewAllLabel} {comments.length} {commentsLabel}
          </Text>
        </TouchableOpacity>
      ) : null}

      {latest ? (
        <Text style={[styles.preview, { color: theme.textMuted }]} numberOfLines={1}>
          <Text style={[styles.previewUser, { color: theme.text }]}>{latest.username} </Text>
          {latest.text}
        </Text>
      ) : null}

      <Pressable style={styles.addRow} onPress={onOpenComments} accessibilityRole="button">
        <Avatar name="" size={26} />
        <Text style={[styles.addComment, { color: theme.textMuted }]} numberOfLines={1}>
          {addCommentLabel}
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
  preview: {
    fontSize: 14,
    paddingHorizontal: 12,
    marginTop: 4,
  },
  previewUser: {
    fontWeight: '700',
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    minHeight: 44,
    gap: 8,
  },
  addComment: {
    fontSize: 13,
  },
});
