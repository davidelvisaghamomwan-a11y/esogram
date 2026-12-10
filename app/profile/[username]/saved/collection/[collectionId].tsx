/**
 * One collection — /profile/:username/saved/collection/:collectionId
 *
 * Deep link: instaclone://profile/alex_travels/saved/collection/travel-spots
 *
 * Post tap opens the post detail.
 */
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { Empty, ScreenHeader } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export default function SavedCollectionScreen() {
  const { username: rawUsername, collectionId: rawId } = useLocalSearchParams<{
    username?: string;
    collectionId?: string;
  }>();
  const theme = useTheme();
  const { width } = useLayout();
  const me = useProfileStore((state) => state.me);
  const collections = useProfileStore((state) => state.collections);
  const posts = useProfileStore((state) => state.posts);

  const username = typeof rawUsername === 'string' && rawUsername ? rawUsername : me;
  const collectionId = typeof rawId === 'string' ? rawId : '';
  const collection = useMemo(
    () => collections.find((item) => item.id === collectionId && item.ownerUsername === username),
    [collections, collectionId, username]
  );
  const items = useMemo(
    () => (collection ? collection.postIds.map((id) => posts.find((post) => post.id === id)).filter((post) => post !== undefined) : []),
    [collection, posts]
  );

  if (!collection) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Collection" />
        <Empty text="This collection is not available." />
      </SafeAreaView>
    );
  }

  const tile = Math.floor((width - 2) / 3);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title={collection.name} subtitle={`${items.length} posts`} />
      {items.length === 0 ? (
        <Empty text="This collection is empty." />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
          <View style={styles.grid}>
            {items.map((post) => (
              <Pressable
                key={post.id}
                onPress={() => go(`/post/${post.id}`)}
                style={{ width: tile, height: tile, padding: 1 }}
                accessibilityRole="button"
                accessibilityLabel="Open post">
                <Image source={{ uri: post.image }} style={styles.tile} />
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
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { width: '100%', height: '100%', backgroundColor: '#EFEFEF' },
});
