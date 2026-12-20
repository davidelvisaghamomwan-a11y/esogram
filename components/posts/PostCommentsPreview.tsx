import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import type { FeedComment } from '@/lib/feed';
import { Icon } from '@/components/Icon';
import { useProfileStore } from '@/store/profileStore';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import { VerifiedInline } from '@/components/verified/VerifiedBadge';
import { splitGifTokens } from '@/lib/mockComments';
import { partialProfileFromAuthor, usePrefetchProfile } from '@/lib/profileQueries';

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
  const users = useProfileStore((state) => state.users);
  const goneAccounts = useAccountDeleteStore((state) => state.gone);
  const publicStatuses = useSuspendedStore((state) => state.publicStatuses);
  const visible = comments.filter(
    (comment) =>
      !goneAccounts[comment.username] &&
      publicStatuses[comment.username]?.status !== 'suspended'
  );
  const prefetchProfile = usePrefetchProfile();
  const shown = visible.slice(-2);
  // The server count can include hidden authors. Subtract the rows we know are
  // gone instead of showing their comments or an inflated number.
  const hiddenHere = comments.length - visible.length;
  const total = Math.max(visible.length, commentCount - hiddenHere);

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
              onPressIn={() =>
                prefetchProfile(
                  partialProfileFromAuthor({
                    userId: comment.userId ?? users[comment.username]?.id,
                    username: comment.username,
                    displayName: users[comment.username]?.displayName,
                    avatar: users[comment.username]?.avatar,
                    isVerified: comment.isVerified ?? users[comment.username]?.isVerified,
                  })
                )
              }
              suppressHighlighting>
              {comment.username}
            </Text>
            <VerifiedInline
              username={comment.username}
              isVerified={Boolean(comment.isVerified || users[comment.username]?.isVerified)}
              size={12}
            />{' '}
            {/* The preview shows the words only: a picture or GIF comment is a
                token in the text, not something to spell out here. */}
            {splitGifTokens(comment.text).text || '📷 Photo'}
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

      {/* No "Add a comment" box under the caption: the feed card ends at the
          time, as on Instagram. The comment icon and the caption open the
          comment sheet instead. */}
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
