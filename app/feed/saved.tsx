/**
 * Saved posts — /feed/saved
 *
 * Deep link: instaclone://feed/saved
 *
 * The same list the bookmark writes to. A post saved in the feed appears here
 * at once, and unsaving from the post detail removes the tile. Collections stay
 * on the profile at /profile/:username/saved.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useFeedStore } from '@/store/feedStore';
import { useProfileStore } from '@/store/profileStore';
import { go, goBack } from '@/utils/navigation';

export default function SavedFeedScreen() {
  const theme = useTheme();
  const { width, contentMax } = useLayout();
  const me = useProfileStore((state) => state.me);
  const profilePosts = useProfileStore((state) => state.posts);
  const profileSaved = useProfileStore((state) => state.savedPostIds);
  const feedPosts = useFeedStore((state) => state.posts);
  const feedSaved = useFeedStore((state) => state.savedIds);

  const items = useMemo(() => {
    const ids = Array.from(new Set([...feedSaved, ...profileSaved]));
    return ids
      .map((id) => {
        const fromFeed = feedPosts.find((post) => post.id === id);
        if (fromFeed) return { id, image: fromFeed.image as string, caption: fromFeed.caption };
        const fromProfile = profilePosts.find((post) => post.id === id);
        if (fromProfile) return { id, image: fromProfile.image, caption: fromProfile.caption };
        return null;
      })
      .filter((item): item is { id: string; image: string; caption: string } => item !== null);
  }, [feedSaved, profileSaved, feedPosts, profilePosts]);

  const tile = Math.floor((Math.min(width, contentMax) - 2) / 3);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/home')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={[styles.headerIcon, { tintColor: theme.text }]}
          />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Saved</Text>
          <Text style={[styles.headerSub, { color: theme.textMuted }]}>
            {items.length} {items.length === 1 ? 'post' : 'posts'}
          </Text>
        </View>
        <Pressable
          onPress={() => go(`/profile/${me}/saved`)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Collections">
          <Ionicons name="albums-outline" size={22} color={theme.text} />
        </Pressable>
      </View>

      {items.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="bookmark-outline" size={44} color={theme.textMuted} />
          <Text style={[styles.emptyTitle, { color: theme.text }]}>No saved posts yet</Text>
          <Text style={[styles.emptyBody, { color: theme.textMuted }]}>
            Tap the bookmark on a post to keep it here.
          </Text>
          <Pressable
            onPress={() => go('/home')}
            style={[styles.emptyButton, { backgroundColor: theme.accent }]}
            accessibilityRole="button">
            <Text style={[styles.emptyButtonText, { color: theme.onAccent }]}>Back to feed</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
          <View style={[styles.grid, { maxWidth: contentMax, alignSelf: 'center' }]}>
            {items.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => go(`/post/${item.id}`)}
                style={{ width: tile, height: tile, padding: 1 }}
                accessibilityRole="button"
                accessibilityLabel="Open saved post">
                <Image source={{ uri: item.image }} style={styles.tile} />
              </Pressable>
            ))}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerIcon: { width: 22, height: 22, resizeMode: 'contain' },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  headerSub: { fontSize: 11, marginTop: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { width: '100%', height: '100%', backgroundColor: '#EFEFEF' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 32 },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyBody: { fontSize: 13, textAlign: 'center' },
  emptyButton: {
    marginTop: 10,
    minHeight: 44,
    borderRadius: 8,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyButtonText: { fontSize: 14, fontWeight: '700' },
});
