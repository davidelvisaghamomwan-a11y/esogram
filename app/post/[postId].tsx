/**
 * Post detail — /post/:postId
 *
 * Deep link: esogram://post/123
 *            https://esogram.app/post/123
 *
 * Every element is a link: username -> profile, location -> explore location,
 * #hashtag -> hashtag page, tagged people -> their profile, comments -> the
 * comment sheet (where commenter names open profiles), share -> deep link.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Image,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { useBlockedStore } from '@/store/blockedStore';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { useFeedStore } from '@/store/feedStore';
import { isFeedApiConfigured, loadHomeFeed, type FeedComment } from '@/lib/feed';
import { useLiveCounts } from '@/lib/liveCounts';
import { fetchPostById } from '@/lib/api';
import { orderPhotoPosts } from '@/lib/exploreViewer';
import { archivePostEverywhere, deleteModeratedPostOptimistically, deletePostOptimistically } from '@/lib/postRemoval';
import { showDeleteError } from '@/utils/deleteError';
import { useModalTransition } from '@/lib/useModalTransition';
import { FeedPhotoDetail } from '@/components/posts/FeedPhotoDetail';
import { ModerationDeleteDialog } from '@/components/posts/ModerationDeleteDialog';
import { ExplorePhotoViewer } from '@/components/explore/ExplorePhotoViewer';
import { ZoomablePhoto } from '@/components/posts/ZoomablePhoto';
import { usePrivateStore } from '@/store/privateStore';
import { useStaffStore } from '@/store/staffStore';
import { buildPostShare } from '@/components/profile/share';
import { CaptionText } from '@/components/profile/CaptionText';
import { LikeAnimation } from '@/components/posts/LikeAnimation';
import { CommentSheet } from '@/components/CommentSheet';
import { useCommentThread } from '@/lib/useCommentThread';
import { ListRow, Notice, ScreenHeader, Sheet, useNotice } from '@/components/profile/ui';
import { BlockConfirmSheet } from '@/components/BlockConfirmSheet';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { go, goBack } from '@/utils/navigation';

const EMPTY_COMMENTS: FeedComment[] = [];

export default function PostDetailScreen() {
  const { postId: rawId, from, order } = useLocalSearchParams<{ postId?: string; from?: string; order?: string }>();
  const postId = typeof rawId === 'string' ? rawId : '';
  // Explore opens a post with ?from=explore, so the header names the way back.
  const source = from === 'explore' ? 'From Explore' : undefined;
  const theme = useTheme();
  const { width, gutter } = useLayout();
  const posts = useProfileStore((state) => state.posts);
  const users = useProfileStore((state) => state.users);
  const comments = useProfileStore((state) => state.comments);
  const likedPosts = useProfileStore((state) => state.likedPosts);
  const savedPostIds = useFeedStore((state) => state.savedIds);
  const toggleSave = useFeedStore((state) => state.toggleSave);
  const feedComments = useFeedStore(
    (state) => state.comments[postId] ?? state.posts.find((item) => item.id === postId)?.comments ?? EMPTY_COMMENTS
  );
  const toggleLikePost = useProfileStore((state) => state.toggleLikePost);
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following);
  const requestedAccounts = usePrivateStore((state) => state.requested);
  const sendFollowRequest = usePrivateStore((state) => state.sendFollowRequest);
  const { notice, show } = useNotice();
  const blockedEntries = useBlockedStore((state) => state.entries);
  const blockedByOthers = useBlockedStore((state) => state.hasBlockedMe);
  const cachedVideo = useFeedVideoStore((state) => state.cachedPosts[postId] ?? null);
  const cachedPosts = useFeedVideoStore((state) => state.cachedPosts);
  const rememberPost = useFeedVideoStore((state) => state.rememberPost);
  const [feedLoading, setFeedLoading] = useState(false);
  // Search/Explore passes the grid's photo order, so the tapped photo opens in
  // the vertical photo viewer and swipes through the grid's photos in order.
  const orderParam = typeof order === 'string' ? order : '';
  const photoPager = useMemo(
    () => orderPhotoPosts(cachedPosts, orderParam ? orderParam.split(',').filter(Boolean) : undefined, postId),
    [cachedPosts, orderParam, postId]
  );

  const post = useMemo(() => posts.find((item) => item.id === postId), [posts, postId]);
  const author = post ? users[post.username] : undefined;
  const liked = Boolean(likedPosts[postId]);
  const saved = savedPostIds.includes(postId) || Boolean(post?.savedByMe);
  // The post's count and its Comments sheet read the same canonical thread.
  const { total: threadCommentCount } = useCommentThread(postId, {
    enabled: Boolean(postId),
    fallbackComments: feedComments,
  });
  // Live comment count (refreshed every 15 s) wins; the thread is the fallback.
  const commentCount = post?.liveCommentCount ?? Math.max(threadCommentCount, (comments[postId] ?? []).length);
  const applyLiveCounts = useProfileStore((state) => state.applyLiveCounts);
  const liveIds = useMemo(() => (postId ? [postId] : []), [postId]);
  useLiveCounts(liveIds, applyLiveCounts);

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [moderationOpen, setModerationOpen] = useState(false);
  const moderationTransition = useModalTransition();
  // The Worker answers whether this account is the administrator or a moderator.
  const staffAccess = useStaffStore((state) => state.hasAccess);
  const checkStaff = useStaffStore((state) => state.check);

  useEffect(() => {
    void checkStaff();
  }, [checkStaff]);
  const [burst, setBurst] = useState(0);
  const [blockOpen, setBlockOpen] = useState(false);
  const lastTap = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (tapTimer.current) clearTimeout(tapTimer.current);
    },
    [],
  );

  // A shared post may be anywhere in the feed, so fetch its id directly.
  useEffect(() => {
    if (post || cachedVideo || !postId) return;
    let alive = true;
    setFeedLoading(true);
    const lookup = isFeedApiConfigured
      ? fetchPostById(postId)
      : loadHomeFeed(null, 20).then((page) => page.posts.find((item) => item.id === postId) ?? null);
    void lookup
      .then((found) => {
        if (alive && found && found.id === postId) rememberPost(found);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setFeedLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [cachedVideo, me, post, postId, rememberPost]);

  // A Search/Explore photo opens the viewer at that post before any other
  // branch, so a grid photo always pages through the grid's photos.
  if (photoPager.index >= 0) {
    return (
      <ExplorePhotoViewer
        posts={photoPager.posts}
        initialIndex={photoPager.index}
        onBack={() => goBack('/explore')}
      />
    );
  }

  if (feedLoading && !post && !cachedVideo) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Post" subtitle={source} />
        <Text style={[styles.missingText, { color: theme.textMuted, textAlign: 'center', marginTop: 48 }]}>
          Loading post…
        </Text>
      </SafeAreaView>
    );
  }

  // A feed card has no profile-post row. A photo opens its full detail here;
  // a video redirects to the video route. Shared links never dead-end.
  if (!post && cachedVideo?.media.some((item) => item.type === 'image')) {
    return <FeedPhotoDetail post={cachedVideo} />;
  }
  if (!post && cachedVideo?.media.some((item) => item.type === 'video')) {
    return <Redirect href={`/post/${postId}/video`} />;
  }

  if (!post || !author) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Post" subtitle={source} />
        <View style={styles.missing}>
          <Text style={[styles.missingText, { color: theme.textMuted }]}>
            This post is not available.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  /*
   * Block gate: neither side can reach the post. It opens the generic
   * "not available" page, never the photo or the caption, so a block stays
   * private and a shared link cannot reveal it.
   */
  if (
    post.username !== me &&
    (blockedEntries.some((entry) => entry.username === post.username) ||
      blockedByOthers.includes(post.username))
  ) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Post" subtitle={source} />
        <View style={styles.missing}>
          <Text style={[styles.missingText, { color: theme.textMuted }]}>
            This post is not available.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  /*
   * Privacy gate: a post from a private account is visible only to the owner
   * and to followers. The deep link keeps working, but it opens this notice,
   * not the photo, the caption or the comments.
   */
  if (
    author.isPrivate &&
    post.username !== me &&
    !(following[me] ?? []).includes(post.username)
  ) {
    const isRequested = requestedAccounts.includes(post.username);
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Post" />
        <View style={styles.privateBlock}>
          <View style={[styles.privateCircle, { borderColor: theme.border }]}>
            <Ionicons name="lock-closed-outline" size={40} color={theme.textMuted} />
          </View>
          <Text style={[styles.privateTitle, { color: theme.text }]}>This post is from a private account</Text>
          <Text style={[styles.privateText, { color: theme.textMuted }]}>
            Follow @{post.username} to see their photos and videos.
          </Text>
          <Pressable
            onPress={() => {
              void sendFollowRequest(post.username);
              show(isRequested ? 'Follow request cancelled' : 'Follow request sent');
            }}
            style={[styles.privateButton, { backgroundColor: isRequested ? theme.surface : theme.accent, borderColor: theme.border }]}
            accessibilityRole="button">
            <Text style={[styles.privateButtonText, { color: isRequested ? theme.text : '#FFFFFF' }]}>
              {isRequested ? 'Requested' : 'Follow'}
            </Text>
          </Pressable>
          <Pressable onPress={() => goBack('/home')} accessibilityRole="button" style={styles.privateLink}>
            <Text style={[styles.privateLinkText, { color: theme.textMuted }]}>Go back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const mediaSize = Math.min(width, 640);

  /**
   * One tap shows the tagged people, two taps like the post. The single tap
   * waits 260ms so a double tap never flashes the tag chips first.
   */
  const onMediaPress = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      if (tapTimer.current) {
        clearTimeout(tapTimer.current);
        tapTimer.current = null;
      }
      lastTap.current = 0;
      if (!liked) toggleLikePost(post.id);
      setBurst((value) => value + 1);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      return;
    }
    lastTap.current = now;
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      setTagsOpen((value) => !value);
    }, 260);
  };

  const share = async () => {
    try {
      await Share.share({ message: buildPostShare(post.id) });
    } catch {
      show('Could not open the share sheet.');
    }
  };

  const copyLink = async () => {
    await Clipboard.setStringAsync(buildPostShare(post.id).split('\n')[1]);
    setMoreOpen(false);
    show('Link copied');
  };

  /** The administrator and moderators can delete any post, without archive. */
  const deleteAsStaff = () => {
    moderationTransition.afterClose(() => setMoreOpen(false), () => setModerationOpen(true));
  };

  const deleteOwnPost = () => {
    setMoreOpen(false);
    Alert.alert('Delete post?', 'Move it to your archive, or delete it for good.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Archive',
        onPress: () => {
          archivePostEverywhere(post);
          show('Post moved to your archive');
          goBack('/profile');
        },
      },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void deletePostOptimistically(post.id).then((deleted) => { if (!deleted) showDeleteError('post'); });
          goBack('/profile');
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title="Post"
        subtitle={source}
        right={
          <Pressable onPress={() => setMoreOpen(true)} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="More">
            <Ionicons name="ellipsis-horizontal" size={22} color={theme.text} />
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Author */}
        <Pressable
          onPress={() => go(`/profile/${author.username}`)}
          style={styles.authorRow}
          accessibilityRole="button"
          accessibilityLabel={`Open ${author.username} profile`}>
          <Image source={{ uri: author.avatar }} style={styles.avatar} />
          <View style={{ flex: 1 }}>
            <View style={styles.authorNameRow}>
              <Text style={[styles.authorName, { color: theme.text }]}>{author.username}</Text>
              <VerifiedBadge
                username={author.username}
                isVerified={Boolean(author.isVerified)}
                showUsername={false}
                size={14}
              />
            </View>
            {post.locationName ? (
              <Text style={[styles.location, { color: theme.textMuted }]} numberOfLines={1}>
                {post.locationName}
              </Text>
            ) : null}
          </View>
        </Pressable>

        {/* Photo + tagged people */}
        <Pressable
          onPress={onMediaPress}
          style={{ width: mediaSize, height: mediaSize, alignSelf: 'center' }}
          accessibilityRole="button"
          accessibilityLabel="Post photo. Double tap to like, tap to show tagged people">
          <ZoomablePhoto source={post.image} />
          <LikeAnimation trigger={burst} />
          {tagsOpen
            ? post.tagged.map((tag, index) => (
                <Pressable
                  key={tag}
                  onPress={() => go(`/profile/${tag}`)}
                  style={[
                    styles.tagChip,
                    {
                      left: 24 + (index % 2) * 110,
                      top: 40 + Math.floor(index / 2) * 52,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${tag} profile`}>
                  <Image source={{ uri: users[tag]?.avatar }} style={styles.tagAvatar} />
                  <Text style={styles.tagText} numberOfLines={1}>
                    {tag}
                  </Text>
                </Pressable>
              ))
            : null}
          {post.tagged.length > 0 ? (
            <View style={styles.tagHint}>
              <Ionicons name="pricetag-outline" size={14} color="#FFFFFF" />
              <Text style={styles.tagHintText}>{post.tagged.length}</Text>
            </View>
          ) : null}
        </Pressable>

        {/* Actions */}
        <View style={styles.actions}>
          <View style={styles.actionsLeft}>
            <Pressable
              onPress={() => toggleLikePost(post.id)}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel={liked ? 'Unlike' : 'Like'}>
              <Ionicons name={liked ? 'heart' : 'heart-outline'} size={26} color={liked ? '#FF3040' : theme.text} />
            </Pressable>
            <Pressable
              onPress={() => setCommentsOpen(true)}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Open comments">
              <Ionicons name="chatbubble-outline" size={25} color={theme.text} />
            </Pressable>
            {/* No gift button on your own post: you cannot gift yourself. */}
            {post.username === me ? null : (
              <Pressable onPress={() => go(`/post/${post.id}/gift`)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Gift this post">
                <Ionicons name="gift-outline" size={25} color={theme.text} />
              </Pressable>
            )}
            <Pressable onPress={() => go(`/post/${post.id}/share`)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Share post">
              <Ionicons name="paper-plane-outline" size={25} color={theme.text} />
            </Pressable>
          </View>
          <Pressable
            onPress={() => {
              toggleSave(post.id);
              show(saved ? 'Removed from saved' : 'Saved');
            }}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel={saved ? 'Unsave post' : 'Save post'}>
            <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={25} color={theme.text} />
          </Pressable>
        </View>

        <View style={{ paddingHorizontal: gutter }}>
          <Text style={[styles.likes, { color: theme.text }]} onPress={() => go(`/post/${post.id}/likes`)}>
            {post.likes} likes
          </Text>
          <CaptionText
            caption={`${author.username} ${post.caption}`}
            style={[styles.caption, { color: theme.text }]}
          />
          {cachedVideo?.linkUrl && /^https?:\/\//i.test(cachedVideo.linkUrl) ? (
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(cachedVideo.linkUrl!).catch(() => Alert.alert('Could not open link'))}>
              <Text numberOfLines={1} style={{ color: theme.accent }}>{cachedVideo.linkUrl}</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={() => setCommentsOpen(true)} accessibilityRole="button">
            <Text style={[styles.comments, { color: theme.textMuted }]}>
              {commentCount === 0 ? 'Add a comment…' : `View all ${commentCount} comments`}
            </Text>
          </Pressable>
          {post.locationName ? (
            <Pressable
              onPress={() => go(`/explore/location/${post.locationId}`)}
              style={styles.locationRow}
              accessibilityRole="button"
              accessibilityLabel={`Open ${post.locationName}`}>
              <Ionicons name="location-outline" size={14} color={theme.text} />
              <Text style={[styles.locationLink, { color: theme.text }]}>{post.locationName}</Text>
            </Pressable>
          ) : null}
          <Text style={[styles.date, { color: theme.textMuted }]}>
            {new Date(post.createdAt).toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </Text>
        </View>

      </ScrollView>

      <CommentSheet
        visible={commentsOpen}
        postId={post.id}
        postAuthor={post.username}
        commentCount={commentCount}
        fallbackComments={feedComments}
        onClose={() => setCommentsOpen(false)}
      />

      <ModerationDeleteDialog
        visible={moderationOpen}
        username={post.username}
        onClose={() => setModerationOpen(false)}
        onDelete={async (reason, note) => {
          const deleted = await deleteModeratedPostOptimistically(post.id, reason, note);
          if (deleted) goBack('/home');
          else showDeleteError('post');
          return deleted;
        }}
      />
      <Sheet visible={moreOpen} onClose={() => setMoreOpen(false)} onDismiss={moderationTransition.onDismiss} title="Post options">
        {post.username === me ? (
          <ListRow
            title="Delete post"
            subtitle="Removes it from your profile and the feed"
            icon="trash-outline"
            destructive
            onPress={deleteOwnPost}
          />
        ) : null}
        {post.username !== me && staffAccess === true ? (
          <ListRow
            title="Delete post as moderator"
            subtitle="Removes it for everyone, and records the decision"
            icon="shield-half-outline"
            destructive
            onPress={deleteAsStaff}
          />
        ) : null}
        <ListRow
          title="Copy link"
          icon="link-outline"
          onPress={() => {
            void copyLink();
          }}
        />
        <ListRow
          title="Share to…"
          icon="share-outline"
          onPress={() => {
            setMoreOpen(false);
            void share();
          }}
        />
        <ListRow
          title="Report"
          icon="flag-outline"
          onPress={() => {
            setMoreOpen(false);
            go(`/post/${post.id}/report`);
          }}
        />
        <ListRow
          title="Open author profile"
          icon="person-outline"
          onPress={() => {
            setMoreOpen(false);
            go(`/profile/${author.username}`);
          }}
        />
        {post.username !== me ? (
          <ListRow
            title={`Block @${post.username}`}
            subtitle="They lose your follow and cannot message you"
            icon="ban-outline"
            destructive
            onPress={() => {
              setMoreOpen(false);
              setBlockOpen(true);
            }}
          />
        ) : null}
      </Sheet>

      <BlockConfirmSheet
        visible={blockOpen}
        username={post.username}
        onClose={() => setBlockOpen(false)}
        onBlocked={() => {
          show(`@${post.username} blocked`);
          goBack('/home');
        }}
      />

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  authorNameRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 },
  authorName: { fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  location: { fontSize: 11, marginTop: 1 },
  media: { width: '100%', height: '100%', backgroundColor: '#EFEFEF' },

  relatedImage: { width: 120, height: 120, borderRadius: 6, backgroundColor: '#EFEFEF' },
  tagChip: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 8,
    paddingVertical: 5,
    maxWidth: 140,
  },
  tagAvatar: { width: 20, height: 20, borderRadius: 10 },
  tagText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  tagHint: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  tagHintText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 },
  actionsLeft: { flexDirection: 'row', alignItems: 'center' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  likes: { fontSize: 14, fontWeight: '700' },
  caption: { fontSize: 14, lineHeight: 19, marginTop: 4 },
  comments: { fontSize: 13, marginTop: 8 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  locationLink: { fontSize: 13, fontWeight: '600' },
  date: { fontSize: 11, marginTop: 8 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  privateBlock: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 32 },
  privateCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privateTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center', marginTop: 4 },
  privateText: { fontSize: 14, textAlign: 'center', lineHeight: 19 },
  privateButton: {
    minHeight: 36,
    minWidth: 150,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  privateButtonText: { fontSize: 14, fontWeight: '700' },
  privateLink: { paddingVertical: 8 },
  privateLinkText: { fontSize: 14, fontWeight: '600' },
  missingText: { fontSize: 15 },
});
