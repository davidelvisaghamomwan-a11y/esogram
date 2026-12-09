import { useCallback, useEffect, useRef, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Roboto_400Regular,
  Roboto_500Medium,
  Roboto_700Bold,
  useFonts,
} from '@expo-google-fonts/roboto';
import { useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { LanguageMenu } from '@/components/LanguageMenu';
import { Icon } from '@/components/Icon';
import { EsogramLogo } from '@/components/EsogramLogo';
import { PostCard } from '@/components/PostCard';
import { PostSkeleton } from '@/components/posts/PostSkeleton';
import { useVideoVisibility } from '@/lib/hooks/useVideoVisibility';
import { StoryTray } from '@/components/StoryTray';
import { BottomTabBar } from '@/components/BottomTabBar';
import {
  deletePost,
  fetchSearchSuggestions,
  fetchSessionUser,
  setFollowing,
} from '@/lib/api';
import { loadHomeFeed, setPostLiked, setPostSaved, toImageSource } from '@/lib/feed';

// Same page size as the Android feed: 10 posts, then more on scroll.
const PAGE_SIZE = 10;

const INK = '#000000';
const LINE = '#262626';
const TEXT = '#FFFFFF';
const MUTED = '#A8A8A8';

const Home = () => {
  const [fontsLoaded, fontError] = useFonts({
    Roboto_400Regular,
    Roboto_500Medium,
    Roboto_700Bold,
  });
  const { t } = useLanguage();
  const router = useRouter();

  const [posts, setPosts] = useState([]);
  const [stories, setStories] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [note, setNote] = useState('');
  const [myId, setMyId] = useState(null);
  const [suggested, setSuggested] = useState([]);
  const noteTimer = useRef(null);
  const { visibleId, onViewableItemsChanged, viewabilityConfig } = useVideoVisibility();

  const showNote = useCallback((message) => {
    setNote(message);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(''), 2600);
  }, []);

  useEffect(() => () => {
    if (noteTimer.current) clearTimeout(noteTimer.current);
  }, []);

  const labels = {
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
  };

  const loadFirstPage = useCallback(async () => {
    const page = await loadHomeFeed(null, PAGE_SIZE);
    setPosts(page.posts);
    setStories(page.stories);
    setCursor(page.cursor);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadFirstPage();
  }, [loadFirstPage]);

  // The viewer id decides which posts show Delete; suggestions are real
  // accounts from the Worker, never a hard-coded list.
  useEffect(() => {
    let alive = true;
    fetchSessionUser()
      .then((user) => {
        if (alive) setMyId(user?.id ?? null);
      })
      .catch(() => {});
    fetchSearchSuggestions()
      .then((next) => {
        if (alive) setSuggested(next.users);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadFirstPage();
    setRefreshing(false);
  }, [loadFirstPage]);

  const handleLoadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    const page = await loadHomeFeed(cursor, PAGE_SIZE);
    setPosts((current) => [...current, ...page.posts]);
    setCursor(page.cursor);
    setLoadingMore(false);
  }, [cursor, loadingMore]);

  const handleToggleLike = useCallback(async (post) => {
    const liked = !post.likedByMe;
    setPosts((current) =>
      current.map((item) =>
        item.id === post.id
          ? { ...item, likedByMe: liked, likes: Math.max(0, item.likes + (liked ? 1 : -1)) }
          : item
      )
    );
    try {
      await setPostLiked(post.id, liked);
    } catch {
      setPosts((current) =>
        current.map((item) =>
          item.id === post.id
            ? { ...item, likedByMe: post.likedByMe, likes: post.likes }
            : item
        )
      );
    }
  }, []);

  const handleToggleSave = useCallback(async (post) => {
    const saved = !post.savedByMe;
    setPosts((current) =>
      current.map((item) =>
        item.id === post.id ? { ...item, savedByMe: saved } : item
      )
    );
    try {
      await setPostSaved(post.id, saved);
    } catch {
      setPosts((current) =>
        current.map((item) =>
          item.id === post.id ? { ...item, savedByMe: post.savedByMe } : item
        )
      );
    }
  }, []);

  const handleFollowSuggestion = useCallback(async (user) => {
    try {
      await setFollowing(user.id, true);
      setSuggested((current) => current.filter((item) => item.id !== user.id));
    } catch {
      // Leave the card in place so the tap can be tried again.
    }
  }, []);

  // Deleting is a soft delete on the Worker: the post leaves the feed and the
  // profile grid, and its row stays in the account archive.
  const handleDeletePost = useCallback(
    (post) => {
      Alert.alert(t.home.deleteTitle, t.home.deleteBody, [
        { text: t.home.cancel, style: 'cancel' },
        {
          text: t.home.deletePost,
          style: 'destructive',
          onPress: async () => {
            const snapshot = posts;
            setPosts((current) => current.filter((item) => item.id !== post.id));
            try {
              await deletePost(post.id);
              showNote(t.home.deleted);
            } catch {
              setPosts(snapshot);
              showNote(t.home.deleteFailed);
            }
          },
        },
      ]);
    },
    [posts, showNote, t.home]
  );

  const handleOpenStory = useCallback(
    (story) => router.push(`/story?user=${encodeURIComponent(story.author.username)}`),
    [router]
  );
  const handleAddStory = useCallback(() => router.push('/upload'), [router]);
  const handleOpenComments = useCallback(
    (post) => router.push(`/comments?postId=${encodeURIComponent(post.id)}`),
    [router]
  );
  const handleOpenProfile = useCallback(
    (post) => router.push(`/profile?user=${encodeURIComponent(post.author.username)}`),
    [router]
  );
  const handleReport = useCallback(
    () => showNote(t.home.reported),
    [showNote, t.home.reported]
  );
  const handleShare = useCallback(
    async (post) => {
      try {
        await Share.share({
          message: `${post.author.username} on Esogram: ${post.caption}`,
        });
      } catch {
        showNote(t.home.shareFailed);
      }
    },
    [showNote, t.home.shareFailed]
  );

  const footer = (
    <View>
      {loadingMore ? <ActivityIndicator style={styles.loadingMore} color={MUTED} /> : null}
      {suggested.length > 0 ? (
        <View>
          <Text style={styles.sectionTitle}>{t.home.suggested}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {suggested.map((user) => {
              const avatar = toImageSource(user.avatar);
              return (
                <View key={user.id} style={styles.suggestionCard}>
                  <Pressable
                    style={styles.suggestionIdentity}
                    onPress={() =>
                      router.push(`/profile?user=${encodeURIComponent(user.username)}`)
                    }
                    accessibilityRole="button"
                    accessibilityLabel={user.username}>
                    {avatar ? (
                      <Image source={avatar} style={styles.suggestionAvatar} />
                    ) : (
                      <View style={[styles.suggestionAvatar, styles.suggestionInitial]}>
                        <Text style={styles.suggestionInitialText}>
                          {user.username.slice(0, 1).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <Text style={styles.suggestionName} numberOfLines={1}>
                      {user.username}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.followButton}
                    onPress={() => handleFollowSuggestion(user)}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.home.follow} ${user.username}`}>
                    <Text style={styles.followLabel}>{t.home.follow}</Text>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <EsogramLogo tone="light" markWidth={48} fontSize={22} />
          <Image source={require('@/assets/images/down-arrow.png')} style={styles.caret} />
        </View>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => showNote(t.home.notificationsEmpty)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Notifications">
            <Icon name="heart" size={26} color={TEXT} />
          </Pressable>
          <Pressable
            onPress={() => showNote(t.home.messagesEmpty)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Messages">
            <Icon name="share" size={24} color={TEXT} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/upload')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="New post">
            <Icon name="create" size={26} color={TEXT} />
          </Pressable>
        </View>
      </View>
      {note ? <Text style={styles.note}>{note}</Text> : null}

      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={TEXT} />
        }
        ListHeaderComponent={
          <View>
            <StoryTray
              stories={stories}
              yourStoryLabel={t.home.yourStory}
              onPressStory={handleOpenStory}
              onAddStory={handleAddStory}
            />
            <View style={styles.langRow}>
              <LanguageMenu />
            </View>
          </View>
        }
        ListFooterComponent={footer}
        ListEmptyComponent={
          loading ? (
            <View>
              <PostSkeleton />
              <PostSkeleton />
            </View>
          ) : (
            <Text style={styles.empty}>{t.home.noPosts}</Text>
          )
        }
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        renderItem={({ item }) => (
          <PostCard
            post={item}
            labels={labels}
            isVisible={visibleId === null || visibleId === item.id}
            onToggleLike={handleToggleLike}
            onToggleSave={handleToggleSave}
            onOpenComments={handleOpenComments}
            onOpenProfile={handleOpenProfile}
            onShare={handleShare}
            onReport={handleReport}
            canDelete={Boolean(myId) && item.author.id === myId}
            onDelete={handleDeletePost}
          />
        )}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.6}
      />

      <BottomTabBar />
    </SafeAreaView>
  );
};

export default Home;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: INK,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 14,
    backgroundColor: INK,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  caret: {
    width: 14,
    height: 14,
    resizeMode: 'contain',
    tintColor: TEXT,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  note: {
    color: MUTED,
    fontSize: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  langRow: {
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  listContent: {
    paddingBottom: 8,
  },
  loadingMore: {
    marginVertical: 16,
  },
  firstLoad: {
    marginTop: 40,
  },
  empty: {
    marginTop: 40,
    textAlign: 'center',
    color: MUTED,
    fontSize: 14,
  },
  sectionTitle: {
    fontWeight: 'bold',
    fontSize: 16,
    color: TEXT,
    paddingHorizontal: 14,
    paddingTop: 18,
    paddingBottom: 6,
  },
  suggestionCard: {
    width: 150,
    height: 200,
    borderRadius: 12,
    borderWidth: 1,
    margin: 10,
    borderColor: LINE,
    backgroundColor: '#0F0F0F',
    justifyContent: 'center',
    alignItems: 'center',
  },
  suggestionAvatar: {
    width: 90,
    height: 90,
    borderRadius: 45,
  },
  suggestionIdentity: {
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  suggestionName: {
    fontWeight: 'bold',
    color: TEXT,
    marginTop: 10,
    paddingHorizontal: 8,
  },
  suggestionInitial: {
    backgroundColor: '#1A1A1A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestionInitialText: {
    color: TEXT,
    fontSize: 34,
    fontWeight: '700',
  },
  followButton: {
    backgroundColor: '#0095F6',
    borderRadius: 8,
    paddingHorizontal: 28,
    paddingVertical: 6,
    marginTop: 10,
  },
  followLabel: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
});
