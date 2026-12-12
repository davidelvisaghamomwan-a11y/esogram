import { findLocationByName } from '@/lib/mockLocations';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { deletePost as deletePostRemote } from '@/lib/api';
import { archivePostEverywhere, removePostEverywhere } from '@/lib/postRemoval';
import type { FeedPost } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useFollowStore } from '@/store/followStore';
import { useFeedStore, usePostComments } from '@/store/feedStore';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { useFeedPhotoStore } from '@/store/feedPhotoStore';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useFeedViewStore } from '@/store/feedViewStore';
import { BlockConfirmSheet } from '@/components/BlockConfirmSheet';
import { generatePostLink } from '@/utils/deepLink';
import { openPostEditor } from '@/lib/postEdit';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { PostActionBar } from './PostActionBar';
import { PostCaption } from './PostCaption';
import { PostCommentsPreview } from './PostCommentsPreview';
import { PostHeader } from './PostHeader';
import { PostLikes } from './PostLikes';
import { PostMedia } from './PostMedia';
import { PostOptionsModal } from './PostOptionsModal';
import { PostTimestamp } from './PostTimestamp';
import type { PostLabels } from './types';

const DEFAULT_LABELS: PostLabels = {
  likes: 'likes',
  viewAll: 'View all',
  comments: 'comments',
  today: 'Today',
  daysAgo: 'days ago',
  minutesAgo: 'min ago',
  hoursAgo: 'h ago',
  addComment: 'Add a comment…',
  more: 'more',
  likedBy: 'Liked by',
  and: 'and',
  others: 'others',
  sponsored: 'Sponsored',
  savePost: 'Save post',
  unsavePost: 'Remove from saved',
  sharePost: 'Share post',
  report: 'Report',
  deletePost: 'Delete post',
  cancel: 'Cancel',
  reported: 'Report sent. Thanks.',
  play: 'Play',
  pause: 'Pause',
  mute: 'Mute',
  unmute: 'Unmute',
};

type Props = {
  post: FeedPost;
  /** The card is on screen; only visible videos play. */
  isVisible: boolean;
  labels?: Partial<PostLabels>;
  /** The signed-in user wrote this post; the caller knows it by account id. */
  canDelete?: boolean;
  /** The caller removes the post from its list and calls the Worker. */
  onDelete?: (post: FeedPost) => void;
};

/**
 * One post: header, media, actions, likes, caption, comments and time.
 *
 * The card owns every link inside it, so a caption hashtag, a place tag, a
 * commenter name and the three-dot menu all land on their own deep-link route.
 */
export function PostCard({ post, isVisible, labels: overrides, canDelete, onDelete }: Props) {
  const theme = useTheme();
  const router = useRouter();
  const labels = { ...DEFAULT_LABELS, ...overrides };

  const me = useProfileStore((state) => state.me);
  const followingMap = useProfileStore((state) => state.following);
  const unfollowUser = useFollowStore((state) => state.unfollowUser);

  const liked = useFeedStore(
    (state) => Boolean(state.likedIds[post.id] ?? post.likedByMe)
  );
  const saved = useFeedStore(
    (state) => state.savedIds.includes(post.id) || post.savedByMe
  );
  const likedIds = useFeedStore((state) => state.commentLikes);
  const toggleLike = useFeedStore((state) => state.toggleLike);
  const toggleSave = useFeedStore((state) => state.toggleSave);
  const toggleCommentLike = useFeedStore((state) => state.toggleCommentLike);
  const hidePost = useFeedStore((state) => state.hidePost);
  const showToast = useFeedStore((state) => state.showToast);
  const rememberPost = useFeedVideoStore((state) => state.rememberPost);
  const rememberPhotoPosts = useFeedPhotoStore((state) => state.rememberPosts);
  const muteUser = useBlockMuteStore((state) => state.muteUser);
  const unmuteUser = useBlockMuteStore((state) => state.unmuteUser);
  const mutedFor = useBlockMuteStore((state) => state.mutedFor);
  const favoriteAccounts = useFeedViewStore((state) => state.favorites);
  const toggleFavoriteAuthor = useFeedViewStore((state) => state.toggleFavorite);
  const storeComments = usePostComments(post.id);
  const comments = storeComments.length ? storeComments : post.comments;

  const [optionsOpen, setOptionsOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [burst, setBurst] = useState(0);
  const isVideo = post.media.some((item) => item.type === 'video');

  // The video route (/post/:id/video) opens the card that the feed just had.
  useEffect(() => {
    rememberPost(post);
    if (!isVideo) rememberPhotoPosts([post]);
  }, [isVideo, post, rememberPhotoPosts, rememberPost]);

  const isOwn = canDelete ?? post.author.username === me;
  const following = (followingMap[me] ?? []).includes(post.author.username);
  const locationSlug =
    post.locationId ?? findLocationByName(post.location)?.id ?? slugify(post.location ?? '');
  const commentCount = comments.length;

  const haptic = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const like = () => {
    if (!guardRestrictedAction('like')) return;
    haptic();
    toggleLike(post.id);
  };

  const doubleTapLike = () => {
    if (!guardRestrictedAction('like')) return;
    if (!liked) toggleLike(post.id);
    haptic();
    setBurst((value) => value + 1);
  };

  // A tap on the username opens the author's Reels tab of their profile.
  const openProfile = () => router.push(`/profile/${post.author.username}?tab=reels` as never);
  const openComments = () => router.push(`/post/${post.id}/comments` as never);
  const openLikes = () => router.push(`/post/${post.id}/likes` as never);
  const openShare = () => {
    setOptionsOpen(false);
    router.push(`/post/${post.id}/share` as never);
  };
  const openReport = () => {
    setOptionsOpen(false);
    router.push(`/report/post/${post.id}` as never);
  };
  const openLocation = () => {
    if (locationSlug) router.push(`/explore/location/${locationSlug}` as never);
  };
  const openOptions = () => setOptionsOpen(true);

  const copyLink = async () => {
    setOptionsOpen(false);
    await Clipboard.setStringAsync(generatePostLink(post.id));
    showToast('Link copied');
  };

  const notInterested = () => {
    setOptionsOpen(false);
    hidePost(post.id);
  };

  const unfollow = () => {
    setOptionsOpen(false);
    unfollowUser(post.author.username);
    showToast(`Unfollowed ${post.author.username}`);
  };

  const toggleFavorite = () => {
    setOptionsOpen(false);
    const next = !favoriteAccounts.includes(post.author.username);
    toggleFavoriteAuthor(post.author.username);
    showToast(
      next
        ? `Added @${post.author.username} to favorites`
        : `Removed @${post.author.username} from favorites`
    );
  };

  const toggleMuteAuthor = () => {
    setOptionsOpen(false);
    if (mutedFor(post.author.username)) {
      unmuteUser(post.author.username);
      showToast(`Unmuted @${post.author.username}`);
    } else {
      muteUser(post.author.username);
      showToast(`Muted @${post.author.username}`);
    }
  };

  const openBlock = () => {
    setOptionsOpen(false);
    setBlockOpen(true);
  };

  const archive = () => {
    setOptionsOpen(false);
    // The post travels with the call, so the archive can draw it even when the
    // row came from the Worker and not from the device store.
    archivePostEverywhere(post);
    showToast('Post moved to your archive');
  };

  const confirmDelete = () => {
    setOptionsOpen(false);
    // The feed screen owns its list and its notice; it also calls the Worker.
    if (onDelete) {
      onDelete(post);
      return;
    }
    Alert.alert('Delete post?', 'Move it to your archive, or delete it for good.', [
      { text: labels.cancel, style: 'cancel' },
      {
        text: 'Archive',
        onPress: () => {
          archivePostEverywhere(post);
          showToast('Post moved to your archive');
        },
      },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deletePostRemote(post.id);
          } catch {
            showToast('Could not delete the post. Try again.');
            return;
          }
          removePostEverywhere(post.id);
          showToast('Post deleted');
        },
      },
    ]);
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.background, borderBottomColor: theme.border }]}>
      <PostHeader
        post={post}
        onOpenProfile={openProfile}
        onOpenLocation={openLocation}
        onOpenOptions={openOptions}
      />

      <PostMedia
        post={post}
        active={isVisible}
        labels={labels}
        burst={burst}
        onDoubleTapLike={doubleTapLike}
      />

      <PostActionBar
        liked={liked}
        saved={saved}
        onLike={like}
        onComment={openComments}
        onShare={openShare}
        onSave={() => {
          haptic();
          toggleSave(post.id);
        }}
      />

      <PostLikes
        count={post.likes}
        likedBy={post.likedBy}
        onPress={openLikes}
      />

      <PostCaption
        username={post.author.username}
        caption={post.caption}
        tags={post.tags}
        moreLabel={labels.more}
        onOpenProfile={openProfile}
      />

      <PostCommentsPreview
        comments={comments}
        commentCount={commentCount}
        likedIds={likedIds}
        onOpenComments={openComments}
        onToggleCommentLike={toggleCommentLike}
        onOpenProfile={(username) => router.push(`/profile/${username}` as never)}
      />

      <PostTimestamp
        createdAt={post.createdAt}
        minutesAgo={labels.minutesAgo}
        hoursAgo={labels.hoursAgo}
        daysAgo={labels.daysAgo}
        today={labels.today}
      />

      {/* Video audio: the track opens its page; Use audio starts a new reel. */}
      {isVideo && post.audio ? (
        <View style={[styles.audioRow, { borderTopColor: theme.border }]}>
          <Pressable
            onPress={() => router.push(`/reels/audio/${post.audio?.id}` as never)}
            style={styles.audioMain}
            accessibilityRole="link"
            accessibilityLabel={`Open audio ${post.audio?.name}`}>
            <Ionicons name="musical-notes-outline" size={18} color={theme.text} />
            <View style={styles.audioText}>
              <Text style={[styles.audioName, { color: theme.text }]} numberOfLines={1}>
                {post.audio?.name}
              </Text>
              <Text style={[styles.audioArtist, { color: theme.textMuted }]} numberOfLines={1}>
                {post.audio?.artist}
              </Text>
            </View>
          </Pressable>
          <Pressable
            onPress={() => router.push(`/create/reel?audio=${post.audio?.id}` as never)}
            style={[styles.useAudio, { borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel="Use this audio in a reel">
            <Text style={[styles.useAudioText, { color: theme.text }]}>Use audio</Text>
          </Pressable>
        </View>
      ) : null}

      <PostOptionsModal
        visible={optionsOpen}
        isOwn={isOwn}
        following={following}
        labels={labels}
        onClose={() => setOptionsOpen(false)}
        onReport={openReport}
        onUnfollow={unfollow}
        onMute={toggleMuteAuthor}
        onBlock={openBlock}
        muted={Boolean(mutedFor(post.author.username))}
        onCopyLink={() => void copyLink()}
        onShare={openShare}
        onNotInterested={notInterested}
        onEdit={() => {
          setOptionsOpen(false);
          // Edit starts at the caption, never at the photo picker.
          openPostEditor(post);
        }}
        onDelete={confirmDelete}
        onArchive={archive}
        isFavorite={favoriteAccounts.includes(post.author.username)}
        onToggleFavorite={toggleFavorite}
      />

      <BlockConfirmSheet
        visible={blockOpen}
        username={post.author.username}
        onClose={() => setBlockOpen(false)}
        onBlocked={() => showToast(`Blocked @${post.author.username}`)}
      />
    </View>
  );
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

const styles = StyleSheet.create({
  // The card ends close to the time row, so the next post follows at the same
  // distance as the Instagram feed.
  card: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 4,
  },
  audioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  audioMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  audioText: { flex: 1 },
  audioName: { fontSize: 13, fontWeight: '700' },
  audioArtist: { fontSize: 11, marginTop: 1 },
  useAudio: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  useAudioText: { fontSize: 12, fontWeight: '700' },
});
