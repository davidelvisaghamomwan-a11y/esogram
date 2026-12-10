import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import type { FeedPost } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useFeedStore, usePostComments } from '@/store/feedStore';
import { generatePostLink } from '@/utils/deepLink';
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
};

/**
 * One post: header, media, actions, likes, caption, comments and time.
 *
 * The card owns every link inside it, so a caption hashtag, a place tag, a
 * commenter name and the three-dot menu all land on their own deep-link route.
 */
export function PostCard({ post, isVisible, labels: overrides }: Props) {
  const theme = useTheme();
  const router = useRouter();
  const labels = { ...DEFAULT_LABELS, ...overrides };

  const me = useProfileStore((state) => state.me);
  const followingMap = useProfileStore((state) => state.following);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);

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
  const removePost = useFeedStore((state) => state.removePost);
  const showToast = useFeedStore((state) => state.showToast);
  const storeComments = usePostComments(post.id);
  const comments = storeComments.length ? storeComments : post.comments;

  const [optionsOpen, setOptionsOpen] = useState(false);
  const [burst, setBurst] = useState(0);

  const isOwn = post.author.username === me;
  const following = (followingMap[me] ?? []).includes(post.author.username);
  const locationSlug = post.locationId ?? slugify(post.location ?? '');
  const commentCount = comments.length;

  const haptic = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const like = () => {
    haptic();
    toggleLike(post.id);
  };

  const doubleTapLike = () => {
    if (!liked) toggleLike(post.id);
    haptic();
    setBurst((value) => value + 1);
  };

  const openProfile = () => router.push(`/profile/${post.author.username}` as never);
  const openComments = () => router.push(`/post/${post.id}/comments` as never);
  const openLikes = () => router.push(`/post/${post.id}/likes` as never);
  const openShare = () => {
    setOptionsOpen(false);
    router.push(`/post/${post.id}/share` as never);
  };
  const openReport = () => {
    setOptionsOpen(false);
    router.push(`/post/${post.id}/report` as never);
  };
  const openLocation = () => {
    if (locationSlug) router.push(`/explore/location/${locationSlug}` as never);
  };
  const openOptions = () => setOptionsOpen(true);

  // "Create reel from post": the post photo becomes the first frame of a reel.
  const createReel = () => {
    setOptionsOpen(false);
    router.push(`/create/reel?postId=${post.id}` as never);
  };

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
    toggleFollow(post.author.username);
    showToast(`Unfollowed ${post.author.username}`);
  };

  const archive = () => {
    setOptionsOpen(false);
    hidePost(post.id);
    showToast('Post archived');
  };

  const confirmDelete = () => {
    setOptionsOpen(false);
    Alert.alert('Delete post?', 'This photo will be removed from your profile and the feed.', [
      { text: labels.cancel, style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          removePost(post.id);
          const profile = useProfileStore.getState();
          if (profile.posts.some((item) => item.id === post.id)) {
            useProfileStore.setState((state) => ({
              posts: state.posts.filter((item) => item.id !== post.id),
            }));
          }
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

      <PostOptionsModal
        visible={optionsOpen}
        isOwn={isOwn}
        following={following}
        labels={labels}
        onClose={() => setOptionsOpen(false)}
        onReport={openReport}
        onUnfollow={unfollow}
        onCopyLink={() => void copyLink()}
        onShare={openShare}
        onNotInterested={notInterested}
        onCreateReel={createReel}
        onGoToPost={() => {
          setOptionsOpen(false);
          router.push(`/post/${post.id}` as never);
        }}
        onEdit={() => {
          setOptionsOpen(false);
          router.push(`/create/edit?postId=${post.id}` as never);
        }}
        onDelete={confirmDelete}
        onArchive={archive}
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
  card: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 10,
  },
});
