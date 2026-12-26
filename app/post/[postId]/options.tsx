/**
 * Post options — /post/:postId/options
 *
 * screens.md, "Post Options Bottom Sheet (Three-Dot Menu)". The rows use the
 * same post and the same actions as the three-dot menu on a feed post: real
 * follow, mute, block, favorite, link, share, edit, archive and delete.
 */
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { ListRow } from '@/components/ui/ListRow';
import { BlockConfirmSheet } from '@/components/BlockConfirmSheet';
import { ModerationDeleteDialog } from '@/components/posts/ModerationDeleteDialog';
import { SPACE } from '@/lib/design';
import { loadHomeFeed } from '@/lib/feed';
import { openPostEditor } from '@/lib/postEdit';
import { archivePostEverywhere, deleteModeratedPostOptimistically, deletePostOptimistically } from '@/lib/postRemoval';
import { sendRankingSignal } from '@/lib/rankingApi';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useFeedStore, usePost } from '@/store/feedStore';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { useFeedViewStore } from '@/store/feedViewStore';
import { useFollowStore } from '@/store/followStore';
import { useProfileStore } from '@/store/profileStore';
import { useStaffStore } from '@/store/staffStore';
import { showDeleteError } from '@/utils/deleteError';
import { generatePostLink } from '@/utils/deepLink';
import { go, goBack } from '@/utils/navigation';

export default function PostOptionsScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ postId?: string }>();
  const postId = typeof params.postId === 'string' ? params.postId : '';
  const post = usePost(postId);
  const rememberPost = useFeedVideoStore((state) => state.rememberPost);
  const [loading, setLoading] = useState(!post);
  const [blockOpen, setBlockOpen] = useState(false);
  const [moderationOpen, setModerationOpen] = useState(false);

  const me = useProfileStore((state) => state.me);
  const followingMap = useProfileStore((state) => state.following);
  const unfollowUser = useFollowStore((state) => state.unfollowUser);
  const hidePost = useFeedStore((state) => state.hidePost);
  const showToast = useFeedStore((state) => state.showToast);
  const muteUser = useBlockMuteStore((state) => state.muteUser);
  const unmuteUser = useBlockMuteStore((state) => state.unmuteUser);
  const mutedFor = useBlockMuteStore((state) => state.mutedFor);
  const favorites = useFeedViewStore((state) => state.favorites);
  const toggleFavoriteAuthor = useFeedViewStore((state) => state.toggleFavorite);
  const staffAccess = useStaffStore((state) => state.hasAccess);
  const checkStaff = useStaffStore((state) => state.check);

  // A cold start on a shared link: page 1 of the feed fills the cache.
  useEffect(() => {
    if (post || !postId) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    void loadHomeFeed(null, 20)
      .then((page) => {
        if (alive) page.posts.forEach(rememberPost);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [post, postId, rememberPost]);

  const author = post?.author.username ?? '';
  const isOwn = Boolean(post) && author === me;

  useEffect(() => {
    if (post && !isOwn) void checkStaff();
  }, [checkStaff, isOwn, post]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
        <AppHeader title="Options" />
        <View style={styles.center}>
          <ActivityIndicator color={theme.accent} />
        </View>
      </SafeAreaView>
    );
  }

  if (!post) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
        <AppHeader title="Options" />
        <View style={styles.center}>
          <Text style={[type.body, { color: theme.textMuted }]}>
            This post is not available right now.
          </Text>
        </View>
        <ListRow title="Go back" onPress={() => goBack('/home')} divider={false} />
      </SafeAreaView>
    );
  }

  const following = (followingMap[me] ?? []).includes(author);
  const muted = Boolean(mutedFor(author));
  const isFavorite = favorites.includes(author);
  const canModerate = staffAccess === true && !isOwn;

  const copyLink = async () => {
    await Clipboard.setStringAsync(generatePostLink(post.id));
    showToast('Link copied');
  };

  const notInterested = () => {
    hidePost(post.id);
    sendRankingSignal({ postId: post.id, creatorId: post.author.id, signal: 'not_interested' });
    goBack('/home');
  };

  const interested = () => {
    sendRankingSignal({ postId: post.id, creatorId: post.author.id, signal: 'interested' });
    showToast('More like this in your feed');
    goBack('/home');
  };

  const unfollow = () => {
    Alert.alert(`Unfollow @${author}?`, 'Their posts will no longer show in your feed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unfollow',
        style: 'destructive',
        onPress: () => {
          unfollowUser(author);
          showToast(`Unfollowed ${author}`);
        },
      },
    ]);
  };

  const toggleFavorite = () => {
    const next = !isFavorite;
    toggleFavoriteAuthor(author);
    showToast(
      next ? `Added @${author} to favorites` : `Removed @${author} from favorites`
    );
  };

  const toggleMute = () => {
    if (muted) {
      unmuteUser(author);
      showToast(`Unmuted @${author}`);
    } else {
      muteUser(author);
      showToast(`Muted @${author}`);
    }
  };

  const archive = () => {
    archivePostEverywhere(post);
    showToast('Post moved to your archive');
    goBack('/profile');
  };

  const confirmDelete = () => {
    Alert.alert('Delete post?', 'Move it to your archive, or delete it for good.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Archive', onPress: archive },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const deleted = await deletePostOptimistically(post.id);
          if (deleted) {
            showToast('Post deleted');
            goBack('/profile');
          } else {
            showDeleteError('post');
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Options" />
      <ScrollView contentContainerStyle={styles.content}>
        {isOwn ? (
          <>
            <ListRow
              title="Edit"
              icon="create-outline"
              onPress={() => openPostEditor(post)}
            />
            <ListRow title="Archive" icon="archive-outline" onPress={archive} />
            <ListRow title="Delete" icon="trash-outline" destructive onPress={confirmDelete} />
            <ListRow title="Copy link" icon="link-outline" onPress={() => void copyLink()} />
            <ListRow
              title="Share to…"
              icon="share-outline"
              onPress={() => go(`/post/${post.id}/share`)}
            />
          </>
        ) : (
          <>
            <ListRow
              title="Report"
              icon="flag-outline"
              onPress={() => go(`/report/post/${post.id}`)}
            />
            {canModerate ? (
              <ListRow
                title="Delete post as moderator"
                icon="trash-outline"
                destructive
                onPress={() => setModerationOpen(true)}
              />
            ) : null}
            {following ? (
              <ListRow
                title={`Unfollow @${author}`}
                icon="person-remove-outline"
                destructive
                onPress={unfollow}
              />
            ) : null}
            <ListRow
              title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              icon="star-outline"
              onPress={toggleFavorite}
            />
            <ListRow
              title={muted ? `Unmute @${author}` : `Mute @${author}`}
              icon="notifications-off-outline"
              onPress={toggleMute}
            />
            <ListRow
              title="Block author"
              icon="ban-outline"
              destructive
              onPress={() => setBlockOpen(true)}
            />
            <ListRow title="Copy link" icon="link-outline" onPress={() => void copyLink()} />
            <ListRow
              title="Share to…"
              icon="share-outline"
              onPress={() => go(`/post/${post.id}/share`)}
            />
            <ListRow title="Interested" icon="heart-outline" onPress={interested} />
            <ListRow title="Not interested" icon="eye-off-outline" onPress={notInterested} />
            <ListRow
              title="About this account"
              icon="information-circle-outline"
              onPress={() => go(`/profile/${author}`)}
            />
          </>
        )}

        <ListRow title="Cancel" onPress={() => goBack('/home')} divider={false} />
      </ScrollView>

      <ModerationDeleteDialog
        visible={moderationOpen}
        username={author}
        onClose={() => setModerationOpen(false)}
        onDelete={async (reason, note) => {
          const deleted = await deleteModeratedPostOptimistically(post.id, reason, note);
          if (deleted) goBack('/home');
          else showDeleteError('post');
          return deleted;
        }}
      />
      <BlockConfirmSheet
        visible={blockOpen}
        username={author}
        onClose={() => setBlockOpen(false)}
        onBlocked={() => showToast(`Blocked @${author}`)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACE.xl },
  content: { paddingVertical: SPACE.sm },
});
