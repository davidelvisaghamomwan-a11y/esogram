import { useCallback, useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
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
import { EsogramLogo } from '@/components/EsogramLogo';
import { PostCard } from '@/components/PostCard';
import { StoryTray } from '@/components/StoryTray';
import { loadHomeFeed, setPostLiked, setPostSaved } from '@/lib/feed';

// Same page size as the Android feed: 10 posts, then more on scroll.
const PAGE_SIZE = 10;

const SUGGESTED_ACCOUNTS = ['masstikhor', 'raccoon.ai', 'pixelpanda', 'mochi.makes'];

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

  const labels = {
    likes: t.home.likes,
    viewAll: t.home.viewAll,
    comments: t.home.comments,
    today: t.home.today,
    daysAgo: t.home.daysAgo,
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

  const handleOpenStory = useCallback(() => {}, []);
  const handleAddStory = useCallback(() => {}, []);
  const handleOpenComments = useCallback(
    (post) => router.push(`/comments?postId=${encodeURIComponent(post.id)}`),
    [router]
  );
  const handleOpenProfile = useCallback(
    (post) => router.push(`/profile?user=${encodeURIComponent(post.author.username)}`),
    [router]
  );
  const handleOpenMenu = useCallback(() => {}, []);

  const footer = (
    <View>
      {loadingMore ? (
        <ActivityIndicator style={styles.loadingMore} color="#1877F2" />
      ) : null}
      <Text style={styles.sectionTitle}>{t.home.suggested}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {SUGGESTED_ACCOUNTS.map((username) => (
          <View key={username} style={styles.suggestionCard}>
            <Image
              source={require('@/assets/images/profile1.jpg')}
              style={styles.suggestionAvatar}
            />
            <Text style={styles.suggestionName} numberOfLines={1}>
              {username}
            </Text>
            <Text style={styles.suggestionMeta}>{t.home.suggested}</Text>
            <View style={styles.followButton}>
              <Text style={styles.followLabel}>{t.home.follow}</Text>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#ffffff' }} edges={['top', 'bottom']}>
<View style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.push('/upload')}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="New post">
          <Image source={require('@/assets/images/plus.png')} style={styles.headerIcon} />
        </Pressable>
        <EsogramLogo markSize={38} fontSize={25} />
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => router.push('/explore')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Explore">
            <Image
              source={require('@/assets/images/search.png')}
              style={styles.searchIcon}
            />
          </Pressable>
          <Image source={require('@/assets/images/heart (1).png')} style={styles.headerIcon} />
        </View>
      </View>
      <View style={styles.menuRow}>
        <LanguageMenu />
      </View>

      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        ListHeaderComponent={
          <StoryTray
            stories={stories}
            yourStoryLabel={t.home.yourStory}
            onPressStory={handleOpenStory}
            onAddStory={handleAddStory}
          />
        }
        ListFooterComponent={footer}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={styles.firstLoad} color="#1877F2" />
          ) : (
            <Text style={styles.empty}>{t.home.noPosts}</Text>
          )
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item }) => (
          <PostCard
            post={item}
            labels={labels}
            onToggleLike={handleToggleLike}
            onToggleSave={handleToggleSave}
            onOpenComments={handleOpenComments}
            onOpenMenu={handleOpenMenu}
            onOpenProfile={handleOpenProfile}
          />
        )}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.6}
      />
    </View>
</SafeAreaView>
  );
};

export default Home;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 15,
    paddingHorizontal: 22,
  },
  headerIcon: {
    width: 20,
    height: 20,
    resizeMode: 'contain',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  searchIcon: {
    width: 22,
    height: 22,
    resizeMode: 'contain',
  },
  menuRow: {
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    marginTop: -8,
  },
  separator: {
    height: 8,
    backgroundColor: '#f2f2f2',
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
    color: '#8e8e8e',
    fontSize: 14,
  },
  sectionTitle: {
    fontWeight: 'bold',
    fontSize: 18,
    paddingHorizontal: 15,
    paddingTop: 16,
    paddingBottom: 4,
  },
  suggestionCard: {
    width: 170,
    height: 240,
    borderRadius: 10,
    borderWidth: 1,
    margin: 15,
    borderColor: '#b3b0b0',
    backgroundColor: '#ffffff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  suggestionAvatar: {
    width: 120,
    height: 120,
    borderRadius: 60,
  },
  suggestionName: {
    fontWeight: 'bold',
    marginTop: 10,
    paddingHorizontal: 8,
  },
  suggestionMeta: {
    color: '#9f9999',
  },
  followButton: {
    backgroundColor: '#1877F2',
    borderRadius: 5,
    paddingHorizontal: 50,
    paddingVertical: 5,
    marginTop: 10,
  },
  followLabel: {
    color: 'white',
    fontWeight: 'bold',
  },
});
