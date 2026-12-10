/**
 * Home feed — /home and /feed
 *
 * Deep link: instaclone://feed
 *
 * One FlatList holds the whole screen: the story row as a header, the posts as
 * rows, and a suggested-people card after the third post and a suggested post
 * after the fifth. Pull down reloads page one; the end of the list asks for the
 * next page. Photos keep the focus: no card borders, a hairline between posts,
 * and a sticky header with the two badges.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useLanguage } from '@/lib/i18n';
import { useVideoVisibility } from '@/lib/hooks/useVideoVisibility';
import { StoryTray } from '@/components/StoryTray';
import { BottomTabBar } from '@/components/BottomTabBar';
import { PostCard } from '@/components/PostCard';
import { PostSkeleton } from '@/components/posts/PostSkeleton';
import { FeedHeader } from '@/components/feed/FeedHeader';
import { FeedToast } from '@/components/feed/FeedToast';
import { StorySheet } from '@/components/feed/StorySheet';
import { SuggestedUsers } from '@/components/feed/SuggestedUsers';
import { SuggestedPostCard } from '@/components/feed/SuggestedPostCard';
import { useFeedStore } from '@/store/feedStore';
import { useProfileStore } from '@/store/profileStore';

export default function Home() {
  const { t } = useLanguage();
  const theme = useTheme();
  const router = useRouter();
  const { contentMax, safeBottom } = useLayout();

  const posts = useFeedStore((state) => state.posts);
  const status = useFeedStore((state) => state.status);
  const refreshing = useFeedStore((state) => state.refreshing);
  const loadingMore = useFeedStore((state) => state.loadingMore);
  const load = useFeedStore((state) => state.load);
  const refresh = useFeedStore((state) => state.refresh);
  const loadMore = useFeedStore((state) => state.loadMore);
  const showToast = useFeedStore((state) => state.showToast);

  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);

  const [storyUser, setStoryUser] = useState(null);
  const { visibleId, onViewableItemsChanged, viewabilityConfig } = useVideoVisibility();

  useEffect(() => {
    if (status === 'idle') void load();
  }, [status, load]);

  // Story rings come from the accounts on the device. The first one is "Your
  // story" with a + button; the rest open the story viewer.
  const stories = useMemo(() => {
    const now = new Date();
    const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    return Object.values(users)
      .filter((user) => user.username !== me)
      .slice(0, 9)
      .map((user, index) => ({
        id: `story-${user.id}`,
        author: { id: user.id, username: user.username, avatar: user.avatar },
        createdAt: now.toISOString(),
        expiresAt: expires,
        seen: index % 4 === 3,
        isMine: false,
      }));
  }, [users, me]);

  const rows = useMemo(() => {
    const list = posts.map((post) => ({ key: `post-${post.id}`, type: 'post', post }));
    if (list.length > 2) {
      list.splice(3, 0, { key: 'suggested-users', type: 'suggested-users' });
    }
    if (list.length > 4) {
      list.splice(6, 0, { key: 'suggested-post', type: 'suggested-post' });
    }
    return list;
  }, [posts]);

  const labels = useMemo(
    () => ({
      likes: t.home.likes,
      viewAll: t.home.viewAll,
      comments: t.home.comments,
      today: t.home.today,
      daysAgo: t.home.daysAgo,
      minutesAgo: t.home.minutesAgo,
      hoursAgo: t.home.hoursAgo,
      addComment: t.home.addComment,
      more: t.home.more,
      likedBy: t.home.likedBy,
      and: t.home.and,
      others: t.home.others,
      sponsored: t.home.sponsored,
      savePost: t.home.savePost,
      unsavePost: t.home.unsavePost,
      sharePost: t.home.sharePost,
      report: t.home.report,
      deletePost: t.home.deletePost,
      cancel: t.home.cancel,
      reported: t.home.reported,
      play: t.home.play,
      pause: t.home.pause,
      mute: t.home.mute,
      unmute: t.home.unmute,
    }),
    [t.home]
  );

  // `instaclone://story/:username` and this tap open the same viewer.
  const openStory = useCallback(
    (story) => router.push(`/story/${encodeURIComponent(story.author.username)}`),
    [router]
  );
  // The camera tab of the story flow (instaclone://story/camera).
  const addStory = useCallback(() => router.push('/story/camera'), [router]);
  const openStoryProfile = useCallback(
    (username) => router.push(`/profile/${username}`),
    [router]
  );

  const header = (
    <View>
      <StoryTray
        stories={stories}
        yourStoryLabel={t.home.yourStory}
        onPressStory={openStory}
        onLongPressStory={(story) => setStoryUser(story.author.username)}
        onAddStory={addStory}
        yourAvatar={users[me]?.avatar}
      />
    </View>
  );

  const footer = (
    <View>
      {loadingMore ? (
        <ActivityIndicator style={styles.loadingMore} color={theme.textMuted} />
      ) : null}
    </View>
  );

  const empty =
    status === 'loading' || status === 'idle' ? (
      <View>
        <PostSkeleton />
        <PostSkeleton />
        <PostSkeleton />
      </View>
    ) : (
      <View style={styles.emptyState}>
        <Text style={[styles.emptyTitle, { color: theme.text }]}>No posts yet</Text>
        <Text style={[styles.emptyBody, { color: theme.textMuted }]}>
          Follow people to see their photos here.
        </Text>
        <Pressable
          onPress={() => router.push('/explore')}
          style={[styles.emptyButton, { backgroundColor: theme.accent }]}
          accessibilityRole="button"
          accessibilityLabel="Find people">
          <Text style={[styles.emptyButtonText, { color: theme.onAccent }]}>Find people</Text>
        </Pressable>
      </View>
    );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <FeedHeader />
      <FlatList
        data={rows}
        keyExtractor={(item) => item.key}
        showsVerticalScrollIndicator={false}
        style={styles.list}
        contentContainerStyle={[
          styles.listContent,
          { width: '100%', maxWidth: contentMax, alignSelf: 'center' },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.textMuted}
          />
        }
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        ListEmptyComponent={empty}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.6}
        renderItem={({ item }) => {
          if (item.type === 'suggested-users') return <SuggestedUsers />;
          if (item.type === 'suggested-post') return <SuggestedPostCard />;
          return (
            <PostCard
              post={item.post}
              labels={labels}
              isVisible={visibleId === null || visibleId === item.post.id}
            />
          );
        }}
      />

      <View style={{ paddingBottom: safeBottom, backgroundColor: theme.surface }}>
        <BottomTabBar />
      </View>
      <FeedToast />

      <StorySheet
        visible={Boolean(storyUser)}
        username={storyUser ?? ''}
        onClose={() => setStoryUser(null)}
        onMute={() => {
          setStoryUser(null);
          showToast(`${storyUser} is muted`);
        }}
        onHide={() => {
          setStoryUser(null);
          showToast(`${storyUser}'s story is hidden`);
        }}
        onViewProfile={() => {
          const name = storyUser;
          setStoryUser(null);
          if (name) openStoryProfile(name);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  listContent: {
    flexGrow: 1,
  },
  loadingMore: {
    marginVertical: 16,
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingVertical: 48,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  emptyBody: {
    fontSize: 14,
    textAlign: 'center',
  },
  emptyButton: {
    marginTop: 8,
    minHeight: 44,
    minWidth: 140,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  emptyButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
