import { findLocationByName } from '@/lib/mockLocations';
import { useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useRouter } from 'expo-router';
import { Avatar } from '@/components/Avatar';
import { TaggedPeopleSheet } from './TaggedPeopleSheet';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { archivePostEverywhere, deleteModeratedPostOptimistically, deletePostOptimistically } from '@/lib/postRemoval';
import { showDeleteError } from '@/utils/deleteError';
import type { FeedPost } from '@/lib/feed';
import { normalizePostPrivacy, postPrivacyLabels, type PostPrivacySettings } from '@/lib/postPrivacy';
import { updatePostPrivacy, type PostAudience } from '@/lib/api';
import { PostPrivacySheet } from './PostPrivacySheet';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useFollowStore } from '@/store/followStore';
import { markPostSeen, sendRankingSignal } from '@/lib/rankingApi';
import { useFeedStore, usePostComments } from '@/store/feedStore';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { useFeedPhotoStore } from '@/store/feedPhotoStore';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useStaffStore } from '@/store/staffStore';
import { useModalTransition } from '@/lib/useModalTransition';
import { useTagStore } from '@/store/tagStore';
import { useTagHideStore } from '@/store/tagHideStore';
import { fetchPostTags, removeMeFromTag } from '@/lib/tagApi';
import type { Tag } from '@/lib/mockTags';
import { useFeedViewStore } from '@/store/feedViewStore';
import { BlockConfirmSheet } from '@/components/BlockConfirmSheet';
import { GiftButton } from '@/components/gift/GiftButton';
import { generatePostLink } from '@/utils/deepLink';
import { openPostEditor } from '@/lib/postEdit';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { partialProfileFromAuthor, profileRoute } from '@/lib/profileQueries';
import { PostActionBar } from './PostActionBar';
import { RepostSheet, type RepostSheetMode } from './RepostSheet';
import { PostAudioRow } from './PostAudioRow';
import { PostCaption } from './PostCaption';
import { UseEditorTemplate } from './UseEditorTemplate';
import { PostCommentsPreview } from './PostCommentsPreview';
import { PostHeader } from './PostHeader';
import { PostLikes } from './PostLikes';
import { PostMedia } from './PostMedia';
import { PostOptionsModal } from './PostOptionsModal';
import { ModerationDeleteDialog } from './ModerationDeleteDialog';
import { PostShareSheet } from './PostShareSheet';
import { PostTimestamp } from './PostTimestamp';
import { CommentsSheet } from '@/components/profile/CommentsSheet';
import { useProfileViewer } from '@/components/profile/ProfileViewerContext';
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
  /** Optional feed-column width for wide browser layouts. */
  mediaWidth?: number;
  prepareVideo?: boolean;
  onPlaybackStarted?: (postId: string) => void;
  labels?: Partial<PostLabels>;
  /** The signed-in user wrote this post; the caller knows it by account id. */
  canDelete?: boolean;
  /** The caller removes the post from its list and calls the Worker. */
  onDelete?: (post: FeedPost) => void;
  /** Home keeps its own post list; the caller updates the row and calls the Worker. */
  onToggleLike?: (post: FeedPost) => void;
  onToggleSave?: (post: FeedPost) => void;
  /** True when this own post is pinned on the owner's profile grid. */
  pinned?: boolean;
  /** Own profile only: the caller updates the pin state and returns the result. */
  onTogglePin?: (postId: string, pinned: boolean) => Promise<{ ok: boolean; message?: string }> | void;
  /** Draw the small Tagged context label and profile-only hide action. */
  isTaggedView?: boolean;
};

/**
 * One post: header, media, actions, likes, caption, comments and time.
 *
 * The card owns every link inside it, so a caption hashtag, a place tag, a
 * commenter name and the three-dot menu all land on their own deep-link route.
 */
export function PostCard({ post, isVisible, mediaWidth, prepareVideo = false, onPlaybackStarted, labels: overrides, canDelete, onDelete, onToggleLike, onToggleSave, pinned = false, onTogglePin, isTaggedView = false }: Props) {
  const theme = useTheme();
  const router = useRouter();
  const labels = { ...DEFAULT_LABELS, ...overrides };

  const me = useProfileStore((state) => state.me);
  const followingMap = useProfileStore((state) => state.following);
  const unfollowUser = useFollowStore((state) => state.unfollowUser);

  const storeLiked = useFeedStore((state) => state.likedIds[post.id]);
  const storeSaved = useFeedStore((state) => state.savedIds.includes(post.id));
  // A caller that owns the post list updates this row directly; otherwise the
  // feed store is the source of truth for the action bar.
  const liked = onToggleLike ? post.likedByMe : Boolean(storeLiked ?? post.likedByMe);
  const saved = onToggleSave ? post.savedByMe : storeSaved || post.savedByMe;
  const likedIds = useFeedStore((state) => state.commentLikes);
  const toggleLike = useFeedStore((state) => state.toggleLike);
  const toggleSave = useFeedStore((state) => state.toggleSave);
  const toggleRepost = useFeedStore((state) => state.toggleRepost);
  const storePost = useFeedStore((state) => state.posts.find((item) => item.id === post.id));
  const reposted = storePost?.repostedByMe ?? post.repostedByMe ?? false;
  const reposts = storePost?.reposts ?? post.reposts ?? 0;
  const [repostSheet, setRepostSheet] = useState<RepostSheetMode | null>(null);
  const repostedByOther = post.repostedBy && post.repostedBy.username !== post.author.username
    ? post.repostedBy : null;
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
  // Keep comments fetched with the post when local/new comments are added.
  const comments = storeComments.length
    ? [...post.comments.filter((item) => !storeComments.some((stored) => stored.id === item.id)), ...storeComments]
    : post.comments;

  const [optionsOpen, setOptionsOpen] = useState(false);
  const [moderationOpen, setModerationOpen] = useState(false);
  const moderationTransition = useModalTransition();
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [privacy, setPrivacy] = useState<PostPrivacySettings>(() => normalizePostPrivacy({
    audience: (post.audience === 'friends' ? 'FRIENDS' : post.audience === 'subscribers' ? 'SUBSCRIBERS' : post.audience === 'only_me' ? 'ONLY_ME' : post.audience === 'close_friends' ? 'CLOSE_FRIENDS' : 'EVERYONE') as PostAudience,
    allowComments: post.allowComments !== false,
    allowReuse: post.allowReuse === true,
    contentDisclosure: post.contentDisclosure ?? 'none',
    aiGenerated: post.aiGenerated === true,
    subscriberPreviewSeconds: post.subscriberPreviewSeconds ?? 0,
  }));
  const changePrivacy = (patch: Partial<PostPrivacySettings>) => {
    setPrivacy((previous) => normalizePostPrivacy({ ...previous, ...patch }));
    if (!isOwn) return;
    void updatePostPrivacy(post.id, patch)
      .then(async () => {
        // A post made private leaves the pinned list at once.
        if (patch.audience && patch.audience !== 'EVERYONE' && pinned && onTogglePin) {
          const result = await onTogglePin(post.id, false);
          if (result && !result.ok) showToast(result.message || 'Could not update pin. Try again.');
        }
      })
      .catch(() => showToast('Could not save privacy settings'));
  };
  const privacyLabels = postPrivacyLabels(privacy);
  const commentsAllowed = privacy.allowComments;
  const [blockOpen, setBlockOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [taggedPeopleOpen, setTaggedPeopleOpen] = useState(false);
  const profileViewer = useProfileViewer();
  const [meTagRemoved, setMeTagRemoved] = useState(false);
  const [burst, setBurst] = useState(0);
  const isVideo = post.media.some((item) => item.type === 'video');
  // Every video post shows the account header over the clip, never in a white
  // bar above it. A mixed carousel keeps the normal header above the media.
  const headerOverVideo =
    isVideo &&
    post.media.length > 0 &&
    post.media.every((item) => item.type === 'video');

  // The video route (/post/:id/video) opens the card that the feed just had.
  useEffect(() => {
    rememberPost(post);
    if (!isVideo) rememberPhotoPosts([post]);
  }, [isVideo, post, rememberPhotoPosts, rememberPost]);

  const isOwn = canDelete ?? post.author.username === me;
  // The Worker says whether this account is the administrator or a moderator.
  const staffAccess = useStaffStore((state) => state.hasAccess);
  const checkStaff = useStaffStore((state) => state.check);
  const canModerate = staffAccess === true;
  // The viewer is tagged in this post, so the menu offers "Remove me".
  const canRemoveMe = Boolean(me) && Boolean(post.taggedUsers?.includes(me));
  const taggedNames = useMemo(
    () => (post.taggedUsers ?? []).filter((name) => !(meTagRemoved && name === me)),
    [post.taggedUsers, me, meTagRemoved]
  );
  const headerPost = { ...post, privacyLabels, taggedUsers: taggedNames };
  const taggedUsers = useProfileStore((state) => state.users);

  useEffect(() => {
    if (!isOwn) void checkStaff();
  }, [checkStaff, isOwn]);

  // Photo/carousel dwell: 2.5 seconds on screen is a private positive signal.
  useEffect(() => {
    if (!isVisible || profileViewer.active) return;
    markPostSeen(post.id);
    sendRankingSignal({ postId: post.id, signal: 'impression' });
    if (isVideo || post.sensitive) return;
    const timer = setTimeout(() => {
      sendRankingSignal({ postId: post.id, creatorId: post.author.id, signal: 'photo_dwell', value: 2.5 });
    }, 2500);
    return () => clearTimeout(timer);
  }, [isVisible, isVideo, post.id, post.author.id, post.sensitive, profileViewer.active]);
  const following = (followingMap[me] ?? []).includes(post.author.username);
  const locationSlug =
    post.locationId ?? findLocationByName(post.location)?.id ?? slugify(post.location ?? '');
  // The live count (refreshed every 15 s) wins; the loaded list is the fallback.
  const commentCount = commentsAllowed ? (post.liveCommentCount ?? comments.length) : 0;

  const haptic = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const like = () => {
    if (!guardRestrictedAction('like')) return;
    haptic();
    if (onToggleLike) onToggleLike(post);
    else toggleLike(post.id);
  };

  const doubleTapLike = () => {
    if (!guardRestrictedAction('like')) return;
    if (!liked) {
      if (onToggleLike) onToggleLike(post);
      else toggleLike(post.id);
    }
    haptic();
    setBurst((value) => value + 1);
  };

  // A tap on the username opens the author's profile; videos open their Reels
  // tab. The partial header fields travel in route params for 0 ms paint.
  const openProfile = () => {
    // Inside the profile viewer the header always belongs to this profile.
    if (profileViewer.active) return;
    sendRankingSignal({ postId: post.id, creatorId: post.author.id, signal: 'profile_tap' });
    const author = taggedUsers[post.author.username];
    const partial = partialProfileFromAuthor({
      userId: post.author.id,
      username: post.author.username,
      displayName: author?.displayName,
      avatar: author?.avatar || post.author.avatar,
      isVerified: author?.isVerified ?? post.author.isVerified,
    });
    router.push(profileRoute(partial, headerOverVideo && !post.author.isAi ? { tab: 'reels' } : undefined) as never);
  };
  const openCommentProfile = (username: string) => {
    if (profileViewer.active) return;
    const comment = comments.find((item) => item.username === username);
    const author = taggedUsers[username];
    const partial = partialProfileFromAuthor({
      userId: comment?.userId ?? author?.id,
      username,
      displayName: author?.displayName,
      avatar: author?.avatar,
      isVerified: author?.isVerified ?? comment?.isVerified,
    });
    router.push(profileRoute(partial) as never);
  };
  const openHeaderUser = (username: string) => {
    const user = taggedUsers[username];
    profileViewer.beforeLeave?.();
    router.push(profileRoute(partialProfileFromAuthor({
      userId: user?.id, username, displayName: user?.displayName, avatar: user?.avatar, isVerified: user?.isVerified,
    })) as never);
  };
  const openComments = () => {
    if (profileViewer.active) {
      setCommentsOpen(true);
      return;
    }
    router.push(`/post/${post.id}/comments` as never);
  };
  const openLikes = () => {
    if (profileViewer.active) return;
    router.push(`/post/${post.id}/likes` as never);
  };
  // Share opens over the feed: the post stays where it is.
  const openShare = () => {
    setOptionsOpen(false);
    setShareOpen(true);
  };
  const openReport = () => {
    setOptionsOpen(false);
    profileViewer.beforeLeave?.();
    router.push(`/report/post/${post.id}` as never);
  };
  const openLocation = () => {
    if (locationSlug) {
      profileViewer.beforeLeave?.();
      router.push(`/explore/location/${locationSlug}` as never);
    }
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
    sendRankingSignal({ postId: post.id, creatorId: post.author.id, signal: 'not_interested' });
  };

  const interested = () => {
    setOptionsOpen(false);
    sendRankingSignal({ postId: post.id, creatorId: post.author.id, signal: 'interested' });
    showToast('More like this in your feed');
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

  const togglePin = async () => {
    setOptionsOpen(false);
    if (!onTogglePin) return;
    const next = !pinned;
    const result = await onTogglePin(post.id, next);
    if (result && !result.ok) showToast(result.message || 'Could not update pin. Try again.');
    else showToast(next ? 'Pinned to profile' : 'Unpinned from profile');
  };

  const archive = () => {
    setOptionsOpen(false);
    // The post travels with the call, so the archive can draw it even when the
    // row came from the Worker and not from the device store.
    archivePostEverywhere(post);
    showToast('Post moved to your archive');
  };

  /**
   * "Remove me from post": the tag row is deleted on the Worker and the post
   * leaves the Tagged tab. The post stays on the author's profile.
   */
  const hideFromTaggedProfile = () => {
    setOptionsOpen(false);
    useTagHideStore.getState().hide(post.id);
    showToast('Hidden from your Tagged profile');
  };

  const removeMeFromPost = () => {
    setOptionsOpen(false);
    Alert.alert(
      'Remove me from this post?',
      'It leaves your Tagged tab. It stays on the author\u2019s profile, without your tag.',
      [
        { text: labels.cancel, style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            // The chips may already be loaded with their ids; otherwise ask.
            const loaded = useTagStore.getState().tagsFor(post.id).find((tag) => tag.username === me);
            let tag: Tag | undefined = loaded;
            if (!tag) {
              const result = await fetchPostTags(post.id).catch(() => null);
              const rows = result && result.ok && Array.isArray(result.data) ? (result.data as Tag[]) : [];
              tag = rows.find((item) => item.username === me);
            }
            if (tag) {
              const outcome = await removeMeFromTag(tag.id);
              if (!outcome.ok && !outcome.offline) {
                showToast('Could not remove the tag. Try again.');
                return;
              }
            }
            useTagStore.getState().removeMeFromTag(post.id, tag?.id ?? '', true);
            setMeTagRemoved(true);
            useTagHideStore.getState().hide(post.id);
            showToast('Removed from this post');
          },
        },
      ]
    );
  };

  /** Staff delete: no archive, no device copy. The post is gone for everyone. */
  const moderatorDelete = () => {
    moderationTransition.afterClose(() => setOptionsOpen(false), () => setModerationOpen(true));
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
          const deleted = await deletePostOptimistically(post.id);
          if (deleted) showToast('Post deleted');
          else showDeleteError('post');
        },
      },
    ]);
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.background, borderBottomColor: theme.border }]}>
      {repostedByOther ? (
        <Pressable
          style={styles.repostedBanner}
          onPress={() => {
            if (repostedByOther.username === me) {
              router.push(profileRoute({ username: me }, { tab: 'reposts' }) as never);
            } else {
              router.push(profileRoute({ username: repostedByOther.username }) as never);
            }
          }}
          accessibilityRole="button"
          accessibilityLabel={`${repostedByOther.username} reposted`}>
          <Ionicons name="repeat" size={16} color={theme.textMuted} />
          <Text style={[styles.repostedText, { color: theme.textMuted }]}>
            <Text style={{ color: theme.text, fontWeight: '700' }}>{repostedByOther.username}</Text> reposted
          </Text>
        </Pressable>
      ) : null}
      {!headerOverVideo ? (
        <PostHeader
          post={headerPost}
          onOpenProfile={openProfile}
          onOpenUser={openHeaderUser}
          onOpenLocation={openLocation}
          onOpenOptions={openOptions}
        />
      ) : null}

      {post.media.length > 0 ? <View style={styles.mediaWrap}>
        <PostMedia
          post={post}
          active={isVisible}
          mediaWidth={mediaWidth}
          prepare={prepareVideo}
          onPlaybackStarted={onPlaybackStarted}
          labels={labels}
          burst={burst}
          onDoubleTapLike={doubleTapLike}
        />
        {headerOverVideo ? (
          <PostHeader
            overlay
            post={headerPost}
            onOpenProfile={openProfile}
            onOpenUser={openHeaderUser}
            onOpenLocation={openLocation}
            onOpenOptions={openOptions}
          />
        ) : null}
        {isTaggedView ? (
          <View
            pointerEvents="none"
            style={[styles.taggedPill, headerOverVideo ? { top: 62 } : null]}>
            <Text style={styles.taggedPillText}>Tagged</Text>
          </View>
        ) : null}
        {/* A photo's music has a mute button over the picture, like Instagram. */}
        {post.audio && !isVideo && post.media.length === 1 ? (
          <PostAudioRow audio={post.audio} active={isVisible} playable overlay />
        ) : null}
      </View> : null}

      <PostActionBar
        liked={liked}
        saved={saved}
        onLike={like}
        onComment={openComments}
        allowComments={commentsAllowed}
        onShare={openShare}
        onSave={() => {
          haptic();
          if (onToggleSave) onToggleSave(post);
          else toggleSave(post.id);
        }}
        reposted={reposted}
        reposts={reposts}
        onRepost={() => {
          haptic();
          setRepostSheet(reposted ? 'remove' : 'confirm');
        }}
        gift={
          <GiftButton
            receiverId={post.author.username}
            postId={post.id}
            postType={isVideo ? 'video' : 'photo'}
            thumbnail={post.image ?? post.media[0]?.thumbnail ?? post.media[0]?.url ?? null}
            caption={post.caption}
            postGifts={post.gifts ?? 0}
          />
        }
      />

      <PostLikes
        count={post.likes}
        likedBy={post.likedBy}
        onPress={openLikes}
      />

      <PostCaption
        username={post.author.username}
        isVerified={Boolean(post.author.isVerified)}
        caption={post.caption}
        tags={post.tags}
        moreLabel={labels.more}
        onOpenProfile={openProfile}
        onReport={openReport}
      />

      {post.linkUrl && /^https?:\/\//i.test(post.linkUrl) ? (
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(post.linkUrl!).catch(() => Alert.alert('Could not open link'))}>
          <Text numberOfLines={1} style={{ color: theme.accent }}>{post.linkUrl}</Text>
        </Pressable>
      ) : null}

      {post.linkedPostId ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Watch linked video"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
          onPress={() => router.push(`/reel/${encodeURIComponent(post.linkedPostId!)}` as never)}>
          <Ionicons name="videocam-outline" size={16} color={theme.accent} />
          <Text numberOfLines={1} style={{ color: theme.accent, fontWeight: '700' }}>Watch linked video</Text>
        </Pressable>
      ) : null}

      {post.hasEditorTemplate && post.audio?.id ? <UseEditorTemplate postId={post.id} audioId={post.audio.id} color={theme.accent} /> : null}

      {/* Tappable tagged-people summary, matching the native Instagram feed. */}
      {taggedNames.length ? (
        <Pressable
          style={styles.taggedPeopleRow}
          onPress={() => setTaggedPeopleOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`People tagged: ${taggedNames.join(', ')}`}>
          <View style={styles.taggedAvatars}>
            {taggedNames.slice(0, 3).map((name, index) => (
              <View key={name} style={[styles.taggedAvatar, { marginLeft: index ? -9 : 0, zIndex: 3 - index, borderColor: theme.background }]}>
                <Avatar source={taggedUsers[name]?.avatar} name={name} size={22} />
              </View>
            ))}
          </View>
          <Text style={[styles.taggedLine, { color: theme.textMuted }]} numberOfLines={1}>
            Tagged {taggedNames.length === 1 ? `@${taggedNames[0]}` : `@${taggedNames.includes(me) ? me : taggedNames[0]} and ${taggedNames.length - 1} others`}
          </Text>
          <Ionicons name="chevron-forward" size={15} color={theme.textMuted} />
        </Pressable>
      ) : null}
      <TaggedPeopleSheet
        visible={taggedPeopleOpen}
        postId={post.id}
        usernames={taggedNames}
        currentUsername={me}
        onClose={() => setTaggedPeopleOpen(false)}
        onOpenProfile={openCommentProfile}
      />

      {commentsAllowed ? (
        <PostCommentsPreview
          comments={comments}
          commentCount={commentCount}
          likedIds={likedIds}
          onOpenComments={openComments}
          onToggleCommentLike={toggleCommentLike}
          onOpenProfile={openCommentProfile}
        />
      ) : null}

      <PostTimestamp
        createdAt={post.createdAt}
        minutesAgo={labels.minutesAgo}
        hoursAgo={labels.hoursAgo}
        daysAgo={labels.daysAgo}
        today={labels.today}
      />

      <ModerationDeleteDialog
        visible={moderationOpen}
        username={post.author.username}
        onClose={() => setModerationOpen(false)}
        onDelete={async (reason, note) => {
          const deleted = await deleteModeratedPostOptimistically(post.id, reason, note);
          if (deleted) showToast('Post deleted by moderator');
          else showDeleteError('post');
          return deleted;
        }}
      />
      <PostOptionsModal
        visible={optionsOpen}
        onDismiss={moderationTransition.onDismiss}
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
        onInterested={interested}
        onEdit={() => {
          setOptionsOpen(false);
          profileViewer.beforeLeave?.();
          // Edit starts at the caption, never at the photo picker.
          openPostEditor(post);
        }}
        onPrivacy={isOwn ? () => { setOptionsOpen(false); setPrivacyOpen(true); } : undefined}
        pinned={pinned}
        onTogglePin={isOwn && onTogglePin ? () => void togglePin() : undefined}
        onDelete={isOwn ? confirmDelete : moderatorDelete}
        onArchive={archive}
        canModerate={canModerate}
        canRemoveMe={canRemoveMe}
        onRemoveMe={removeMeFromPost}
        canHideFromProfile={isTaggedView}
        onHideFromProfile={hideFromTaggedProfile}
        isFavorite={favoriteAccounts.includes(post.author.username)}
        onToggleFavorite={toggleFavorite}
      />

      <BlockConfirmSheet
        visible={blockOpen}
        username={post.author.username}
        onClose={() => setBlockOpen(false)}
        onBlocked={() => showToast(`Blocked @${post.author.username}`)}
      />

      <PostShareSheet post={{ ...post, allowReuse: privacy.allowReuse }} visible={shareOpen} onClose={() => setShareOpen(false)} />
      <PostPrivacySheet visible={privacyOpen} settings={privacy} onChange={changePrivacy} onClose={() => setPrivacyOpen(false)} />
      <CommentsSheet visible={commentsOpen && commentsAllowed} postId={post.id} onClose={() => setCommentsOpen(false)} fallbackComments={commentsAllowed ? post.comments : []} />
      <RepostSheet
        visible={repostSheet !== null}
        mode={repostSheet ?? 'confirm'}
        username={post.author.username}
        avatar={post.author.avatar}
        caption={post.caption}
        media={post.image ?? post.media[0]?.thumbnail ?? post.media[0]?.url}
        onClose={() => setRepostSheet(null)}
        onConfirm={() => {
          toggleRepost(post.id);
          setRepostSheet('success');
        }}
        onRemove={() => {
          toggleRepost(post.id);
          setRepostSheet(null);
        }}
        onViewFeed={() => setRepostSheet(null)}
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
  repostedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 2,
  },
  repostedText: { fontSize: 13 },
  card: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 4,
  },
  taggedLine: { flex: 1, fontSize: 12, marginLeft: 8 },
  taggedPeopleRow: { minHeight: 34, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, marginTop: 4, marginBottom: 3 },
  taggedAvatars: { flexDirection: 'row', alignItems: 'center' },
  taggedAvatar: { borderWidth: 2, borderRadius: 14 },
  mediaWrap: { position: 'relative' },
  taggedPill: { position: 'absolute', top: 10, left: 10, backgroundColor: 'rgba(255,255,255,0.94)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  taggedPillText: { color: '#111111', fontSize: 12, fontWeight: '700' },
});
