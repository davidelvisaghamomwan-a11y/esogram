import { Image, Pressable, StyleSheet, Text, TouchableOpacity } from 'react-native';
import type { FeedComment } from '@/lib/feed';
import { MUTED } from './theme';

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
  const latest = comments[comments.length - 1];

  return (
    <>
      {comments.length > 0 ? (
        <TouchableOpacity onPress={onOpenComments} hitSlop={6}>
          <Text style={styles.viewAll}>
            {viewAllLabel} {comments.length} {commentsLabel}
          </Text>
        </TouchableOpacity>
      ) : null}

      {latest ? (
        <Text style={styles.preview} numberOfLines={1}>
          <Text style={styles.previewUser}>{latest.username} </Text>
          {latest.text}
        </Text>
      ) : null}

      <Pressable style={styles.addRow} onPress={onOpenComments}>
        <Image source={require('@/assets/images/profile1.jpg')} style={styles.avatar} />
        <Text style={styles.addComment}>{addCommentLabel}</Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  viewAll: {
    color: MUTED,
    fontSize: 14,
    paddingHorizontal: 12,
    marginTop: 5,
  },
  preview: {
    color: MUTED,
    fontSize: 14,
    paddingHorizontal: 12,
    marginTop: 4,
  },
  previewUser: {
    fontWeight: '700',
    color: MUTED,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  avatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#1A1A1A',
  },
  addComment: {
    color: MUTED,
    fontSize: 14,
    marginLeft: 10,
  },
});
