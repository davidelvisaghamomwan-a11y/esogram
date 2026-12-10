/**
 * Saved — /profile/:username/saved
 *
 * Deep link: instaclone://profile/alex_travels/saved
 *
 * Tabs: All Saved | Collections. A post opens /post/:postId; a collection
 * opens /profile/:username/saved/collection/:collectionId. Unsaving from post
 * detail removes the tile here at once, because both screens read the store.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { Empty, ScreenHeader } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

type TabKey = 'all' | 'collections';

export default function SavedScreen() {
  const { username: raw } = useLocalSearchParams<{ username?: string }>();
  const theme = useTheme();
  const { width, gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const posts = useProfileStore((state) => state.posts);
  const savedPostIds = useProfileStore((state) => state.savedPostIds);
  const collections = useProfileStore((state) => state.collections);
  const [tab, setTab] = useState<TabKey>('all');

  const username = typeof raw === 'string' && raw ? raw : me;
  const isMe = username === me;
  const myCollections = useMemo(
    () => collections.filter((collection) => collection.ownerUsername === username),
    [collections, username]
  );
  const savedPosts = useMemo(
    () => savedPostIds.map((id) => posts.find((post) => post.id === id)).filter((post) => post !== undefined),
    [savedPostIds, posts]
  );
  const tile = Math.floor((width - 2) / 3);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title="Saved" subtitle={`@${username}`} />

      <View style={[styles.tabs, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => setTab('all')} style={styles.tab} accessibilityRole="tab">
          <Text style={[styles.tabLabel, { color: tab === 'all' ? theme.text : theme.textMuted }]}>All Saved</Text>
          <View style={[styles.underline, { backgroundColor: tab === 'all' ? theme.text : 'transparent' }]} />
        </Pressable>
        <Pressable onPress={() => setTab('collections')} style={styles.tab} accessibilityRole="tab">
          <Text style={[styles.tabLabel, { color: tab === 'collections' ? theme.text : theme.textMuted }]}>
            Collections
          </Text>
          <View style={[styles.underline, { backgroundColor: tab === 'collections' ? theme.text : 'transparent' }]} />
        </Pressable>
      </View>

      {!isMe ? (
        <Empty text="Saved posts are private to this account." />
      ) : tab === 'all' ? (
        savedPosts.length === 0 ? (
          <Empty text="No saved posts yet. Tap the bookmark on a post to save it." />
        ) : (
          <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
            <View style={styles.grid}>
              {savedPosts.map((post) => (
                <Pressable
                  key={post.id}
                  onPress={() => go(`/post/${post.id}`)}
                  style={{ width: tile, height: tile, padding: 1 }}
                  accessibilityRole="button"
                  accessibilityLabel="Open saved post">
                  <Image source={{ uri: post.image }} style={styles.tile} />
                </Pressable>
              ))}
            </View>
          </ScrollView>
        )
      ) : (
        <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: 32 }}>
          {myCollections.length === 0 ? <Empty text="No collections yet." /> : null}
          {myCollections.map((collection) => (
            <Pressable
              key={collection.id}
              onPress={() => go(`/profile/${username}/saved/collection/${collection.id}`)}
              style={[styles.collection, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`Open ${collection.name} collection`}>
              <Image source={{ uri: collection.cover }} style={styles.collectionCover} />
              <View style={styles.collectionBody}>
                <Text style={[styles.collectionName, { color: theme.text }]}>{collection.name}</Text>
                <Text style={[styles.collectionCount, { color: theme.textMuted }]}>
                  {collection.postIds.length} posts
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
            </Pressable>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', paddingTop: 12 },
  tabLabel: { fontSize: 13, fontWeight: '700' },
  underline: { height: 2, width: '100%', marginTop: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { width: '100%', height: '100%', backgroundColor: '#EFEFEF' },
  collection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    padding: 8,
    marginBottom: 10,
  },
  collectionCover: { width: 60, height: 60, borderRadius: 6 },
  collectionBody: { flex: 1 },
  collectionName: { fontSize: 15, fontWeight: '700' },
  collectionCount: { fontSize: 12, marginTop: 2 },
});
