/**
 * One comment row: avatar, name, text, time, Reply, heart and menu.
 *
 * Layout decisions from the brief:
 *   - avatar on the left, heart on the right, so the thumb can like without
 *     covering the text;
 *   - a pinned comment shows a pin icon next to the name, and it sits first
 *     in the list because the store sorts it that way;
 *   - replies hang under the parent behind a thin grey line, with
 *     "View all N replies" and one preview row, so a long thread does not
 *     flood the sheet.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { Comment } from '@/lib/mockComments';
import { commentTimeAgo, formatCount } from '@/lib/mockComments';
import { CommentText } from '@/components/comments/CommentText';
import { go } from '@/utils/navigation';
import { TranslateText } from '@/components/TranslateText';

export function CommentRow({
  comment,
  avatar,
  liked,
  replies,
  replyAvatars,
  isOwner,
  isPostOwner,
  onLike,
  onReply,
  onMenu,
  onOpenReplies,
  onOpenLikes,
  dense = false,
}: {
  comment: Comment;
  avatar?: string;
  liked: boolean;
  replies: Comment[];
  replyAvatars: Record<string, string | undefined>;
  /** True when the signed-in user wrote this comment. */
  isOwner: boolean;
  /** True when the signed-in user owns the post, so it can be pinned. */
  isPostOwner: boolean;
  onLike: () => void;
  onReply: () => void;
  onMenu: () => void;
  onOpenReplies: () => void;
  onOpenLikes: () => void;
  dense?: boolean;
}) {
  const theme = useTheme();
  const count = comment.likedBy.length;
  const preview = replies[0];

  return (
    <View style={[styles.row, dense ? styles.rowDense : null]}>
      <Pressable
        onPress={() => go(`/profile/${comment.username}`)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${comment.username}`}>
        <Image
          source={{ uri: avatar ?? `https://picsum.photos/seed/${comment.username}/80/80` }}
          style={[styles.avatar, dense ? styles.avatarSmall : null]}
        />
      </Pressable>

      <View style={styles.body}>
        {comment.pinned ? (
          <View style={styles.pinRow}>
            <Ionicons name="pin" size={11} color={theme.textMuted} />
            <Text style={[styles.pinLabel, { color: theme.textMuted }]}>Pinned</Text>
          </View>
        ) : null}
        <CommentText text={comment.text} author={comment.username} />
        <TranslateText text={comment.text} />

        <View style={styles.metaRow}>
          <Text style={[styles.meta, { color: theme.textMuted }]}>
            {commentTimeAgo(comment.createdAt)}
          </Text>
          <Pressable onPress={onOpenLikes} hitSlop={6} accessibilityRole="button" accessibilityLabel="See likes">
            <Text style={[styles.meta, { color: theme.textMuted }]}>
              {count > 0 ? `${formatCount(count)} ${count === 1 ? 'like' : 'likes'}` : 'Like'}
            </Text>
          </Pressable>
          <Pressable onPress={onReply} hitSlop={6} accessibilityRole="button" accessibilityLabel="Reply">
            <Text style={[styles.metaBold, { color: theme.textMuted }]}>Reply</Text>
          </Pressable>
          {isOwner || isPostOwner ? (
            <Pressable onPress={onMenu} hitSlop={6} accessibilityRole="button" accessibilityLabel="Comment options">
              <Ionicons name="ellipsis-horizontal" size={15} color={theme.textMuted} />
            </Pressable>
          ) : null}
        </View>

        {replies.length > 0 ? (
          <View style={[styles.replies, { borderLeftColor: theme.border }]}>
            {preview ? (
              <Pressable
                onPress={onOpenReplies}
                style={styles.previewRow}
                accessibilityRole="button"
                accessibilityLabel={`See reply from ${preview.username}`}>
                <Image
                  source={{
                    uri: replyAvatars[preview.username] ??
                      `https://picsum.photos/seed/${preview.username}/60/60`,
                  }}
                  style={styles.previewAvatar}
                />
                <View style={styles.previewText}>
                  <CommentText text={preview.text} author={preview.username} numberOfLines={2} />
                </View>
              </Pressable>
            ) : null}
            <Pressable
              onPress={onOpenReplies}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={`View all ${replies.length} replies`}>
              <Text style={[styles.viewReplies, { color: theme.textMuted }]}>
                View all {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <Pressable
        onPress={() => {
          if (!liked) void Haptics.selectionAsync().catch(() => {});
          onLike();
        }}
        style={styles.heart}
        accessibilityRole="button"
        accessibilityLabel={liked ? 'Unlike comment' : 'Like comment'}
        accessibilityState={{ selected: liked }}>
        <Ionicons
          name={liked ? 'heart' : 'heart-outline'}
          size={16}
          color={liked ? theme.danger : theme.textMuted}
        />
        {count > 0 ? (
          <Text style={[styles.heartCount, { color: liked ? theme.danger : theme.textMuted }]}>
            {formatCount(count)}
          </Text>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 9 },
  rowDense: { paddingVertical: 7 },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#EFEFEF' },
  avatarSmall: { width: 28, height: 28, borderRadius: 14 },
  body: { flex: 1, minWidth: 0 },
  pinRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginBottom: 2 },
  pinLabel: { fontSize: 10, fontWeight: '600' },
  previewText: { flex: 1, minWidth: 0 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 3 },
  meta: { fontSize: 11 },
  metaBold: { fontSize: 11, fontWeight: '700' },
  replies: { marginTop: 6, paddingLeft: 10, borderLeftWidth: StyleSheet.hairlineWidth, gap: 4 },
  previewRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  previewAvatar: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#EFEFEF' },
  viewReplies: { fontSize: 11, fontWeight: '600', paddingVertical: 2 },
  heart: { alignItems: 'center', minWidth: 32, paddingTop: 2, gap: 1 },
  heartCount: { fontSize: 10 },
});
