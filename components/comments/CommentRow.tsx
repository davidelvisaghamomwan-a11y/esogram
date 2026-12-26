/**
 * One comment row, as Instagram draws it:
 *
 *   [photo]  username  2d                     ♡
 *            the comment text
 *            Reply   Menu
 *            [photo] Reply to username…
 *
 * Decisions from the brief:
 *   - the name and the time share the first line, so the text gets the full
 *     width underneath;
 *   - Reply and Menu are words, not icons, because they are the two things a
 *     reader does next;
 *   - the heart stays on the right edge, where the thumb reaches it;
 *   - a reply prompt sits indented under the comment, with your own photo, the
 *     way the reference sheet shows it. A tap starts a reply to that comment.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { useTheme } from '@/lib/theme';
import type { Comment } from '@/lib/mockComments';
import { commentLikeCount, commentTimeAgo, formatLikeCount } from '@/lib/mockComments';
import { CommentText } from '@/components/comments/CommentText';
import { partialProfileFromAuthor, profileRoute, usePrefetchProfile } from '@/lib/profileQueries';
import { useProfileStore } from '@/store/profileStore';
import { go } from '@/utils/navigation';

export function CommentRow({
  comment,
  avatar,
  myAvatar,
  liked,
  replies,
  replyAvatars,
  onLike,
  onReply,
  onMenu,
  onLongPress,
  onOpenReplies,
  onOpenLikes,
  dense = false,
  highlighted = false,
}: {
  comment: Comment;
  avatar?: string;
  /** The signed-in photo, shown in the reply prompt. */
  myAvatar?: string;
  liked: boolean;
  replies: Comment[];
  replyAvatars: Record<string, string | undefined>;
  onLike: () => void;
  onReply: () => void;
  onMenu: () => void;
  /** A long press opens the same menu, the way a finger expects. */
  onLongPress?: () => void;
  onOpenReplies: () => void;
  /** Kept for the callers that pass it; the likes screen opens from the name. */
  onOpenLikes?: () => void;
  dense?: boolean;
  /** True when a notification opened this comment. */
  highlighted?: boolean;
}) {
  const theme = useTheme();
  const prefetchProfile = usePrefetchProfile();
  const users = useProfileStore((state) => state.users);
  const storedAuthor = users[comment.username];
  const commentAuthor = partialProfileFromAuthor({
    userId: comment.userId ?? storedAuthor?.id,
    username: comment.username,
    displayName: storedAuthor?.displayName,
    avatar: avatar ?? storedAuthor?.avatar,
    isVerified: comment.isVerified ?? storedAuthor?.isVerified,
  });
  const openProfile = () => go(profileRoute(commentAuthor));

  const longPress = Gesture.LongPress()
    .minDuration(400)
    .runOnJS(true)
    .onStart(() => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onLongPress?.();
    });

  return (
    <View
      testID={highlighted ? 'notification-highlight-comment' : undefined}
      style={[
        styles.row,
        dense ? styles.rowDense : null,
        highlighted
          ? [styles.rowHighlighted, { backgroundColor: theme.accent + '22', borderLeftColor: theme.accent }]
          : null,
      ]}>
      <Pressable
        onPress={openProfile}
        onPressIn={() => prefetchProfile(commentAuthor)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${comment.username}`}>
        <EsogramAvatar imageUrl={avatar} username={comment.username} size={dense ? 32 : 40} />
      </Pressable>

      <GestureDetector gesture={longPress}>
      <View style={styles.body}>
        {comment.pinned ? (
          <View style={styles.pinRow}>
            <Ionicons name="pin" size={11} color={theme.textMuted} />
            <Text style={[styles.pinLabel, { color: theme.textMuted }]}>Pinned by creator</Text>
          </View>
        ) : null}

        <View style={styles.nameRow}>
          <Pressable
            onPress={openProfile}
            onPressIn={() => prefetchProfile(commentAuthor)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${comment.username}`}>
            <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
              {comment.username}
            </Text>
          </Pressable>
          <Text style={[styles.time, { color: theme.textMuted }]}>
            {commentTimeAgo(comment.createdAt)}
          </Text>
        </View>

        <CommentText text={comment.text} size={15} />

        <View style={styles.actionsRow}>
          <Pressable onPress={onReply} hitSlop={8} accessibilityRole="button" accessibilityLabel="Reply">
            <Text style={[styles.action, { color: theme.textMuted }]}>Reply</Text>
          </Pressable>
          <Pressable onPress={onMenu} hitSlop={8} accessibilityRole="button" accessibilityLabel="Comment menu">
            <Text style={[styles.action, { color: theme.textMuted }]}>Menu</Text>
          </Pressable>
        </View>

        {/* The reply prompt, indented under the comment: your photo and the name. */}
        <Pressable
          onPress={onReply}
          style={styles.replyPrompt}
          accessibilityRole="button"
          accessibilityLabel={`Reply to ${comment.username}`}>
          <EsogramAvatar imageUrl={myAvatar} username="you" size={26} />
          <Text style={[styles.replyPromptText, { color: theme.textMuted }]} numberOfLines={1}>
            Reply to {comment.username}…
          </Text>
        </Pressable>

        {replies.length > 0 ? (
          <Pressable
            onPress={onOpenReplies}
            hitSlop={4}
            style={styles.viewRepliesRow}
            accessibilityRole="button"
            accessibilityLabel={`View all ${replies.length} replies`}>
            {replies[0] ? (
              <EsogramAvatar
                imageUrl={replyAvatars[replies[0].username]}
                username={replies[0].username}
                size={20}
              />
            ) : null}
            <Text style={[styles.viewReplies, { color: theme.textMuted }]}>
              View all {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
            </Text>
          </Pressable>
        ) : null}
      </View>
      </GestureDetector>

      <View style={styles.heartColumn}>
        {/* The heart only likes or unlikes this comment. */}
        <Pressable
          onPress={() => {
            if (!liked) void Haptics.selectionAsync().catch(() => {});
            onLike();
          }}
          style={styles.heart}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={liked ? 'Unlike comment' : 'Like comment'}
          accessibilityState={{ selected: liked }}>
          <Ionicons
            name={liked ? 'heart' : 'heart-outline'}
            size={22}
            color={liked ? theme.danger : theme.textMuted}
          />
        </Pressable>
        {/* The count opens the list of who liked it. */}
        {commentLikeCount(comment) > 0 ? (
          <Pressable
            onPress={onOpenLikes}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`View ${commentLikeCount(comment)} ${commentLikeCount(comment) === 1 ? 'like' : 'likes'}`}>
            <Text style={[styles.heartCount, { color: theme.textMuted }]}>
              {formatLikeCount(commentLikeCount(comment))}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 10, alignItems: 'flex-start' },
  rowDense: { paddingVertical: 8 },
  rowHighlighted: { borderLeftWidth: 3, borderRadius: 10, marginHorizontal: 6, paddingLeft: 10 },
  body: { flex: 1, minWidth: 0 },
  pinRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginBottom: 2 },
  pinLabel: { fontSize: 10, fontWeight: '600' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  username: { fontSize: 14, fontWeight: '700' },
  time: { fontSize: 12 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 6 },
  action: { fontSize: 13, fontWeight: '600' },
  replyPrompt: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  replyPromptText: { fontSize: 14, flexShrink: 1 },
  viewRepliesRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  viewReplies: { fontSize: 12, fontWeight: '600' },
  heartColumn: { alignItems: 'center', minWidth: 32 },
  heart: { paddingTop: 2, minWidth: 32, alignItems: 'center' },
  heartCount: { fontSize: 11, marginTop: 2 },
});
