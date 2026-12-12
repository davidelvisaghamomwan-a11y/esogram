/**
 * Saved — /profile/:username/saved
 *
 * Deep link: esogram://profile/alex_travels/saved
 *
 * Tabs: All Saved | Collections. A post opens /post/:postId; a collection
 * opens /profile/:username/saved/collection/:collectionId. Unsaving from post
 * detail removes the tile here at once, because both screens read the store.
 */
import { Ionicons } from '@expo/vector-icons';
import { useSavedStore } from '@/store/savedStore';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { useFeedStore } from '@/store/feedStore';
import type { FeedPost } from '@/lib/feed';
import { PostCard } from '@/components/PostCard';
import { useVideoVisibility } from '@/lib/hooks/useVideoVisibility';
import { Empty, ListRow, Notice, ScreenHeader, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

type TabKey = 'all' | 'collections';

export default function SavedScreen() {
  const { username: raw } = useLocalSearchParams<{ username?: string }>();
  const theme = useTheme();
  const { gutter, contentMax, safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const profilePosts = useProfileStore((state) => state.posts);
  const profileSavedIds = useProfileStore((state) => state.savedPostIds);
  const feedPosts = useFeedStore((state) => state.posts);
  const feedSavedIds = useFeedStore((state) => state.savedIds);
  const loadSaved = useFeedStore((state) => state.loadSaved);
  const toggleSaved = useFeedStore((state) => state.toggleSave);
  const collections = useProfileStore((state) => state.collections);
  const [tab, setTab] = useState<TabKey>('all');
  const [menuPost, setMenuPost] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const { visibleId, onViewableItemsChanged, viewabilityConfig } = useVideoVisibility();
  const createCollection = useSavedStore((state) => state.createCollection);
  const addToCollection = useSavedStore((state) => state.addToCollection);
  const { notice, show } = useNotice();

  useEffect(() => { void loadSaved(); }, [loadSaved]);

  const username = typeof raw === 'string' && raw ? raw : me;
  const isMe = username === me;
  const myCollections = useMemo(
    () => collections.filter((collection) => collection.ownerUsername === username),
    [collections, username]
  );
  const savedPostIds = useMemo(
    () => [...new Set([...feedSavedIds, ...profileSavedIds])],
    [feedSavedIds, profileSavedIds]
  );
  // Keep the Saved tab in the same vertical, full-card feed layout as Home.
  // D1 is the source of truth; feedPosts contains the hydrated FeedPost rows.
  const savedPosts = useMemo(
    () => savedPostIds
      .map((id) => feedPosts.find((post) => post.id === id))
      .filter((post): post is FeedPost => Boolean(post)),
    [savedPostIds, feedPosts]
  );
  const refreshSaved = async () => {
    setRefreshing(true);
    try {
      await loadSaved();
    } finally {
      setRefreshing(false);
    }
  };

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
        <FlatList
          data={savedPosts}
          keyExtractor={(post) => post.id}
          style={{ flex: 1 }}
          contentContainerStyle={{
            width: '100%',
            maxWidth: contentMax,
            alignSelf: 'center',
            flexGrow: 1,
            paddingBottom: 8 + safeBottom,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refreshSaved()}
              tintColor={theme.textMuted}
            />
          }
          ListEmptyComponent={
            <View style={{ flex: 1, paddingTop: 40 }}>
              <Empty text="No saved posts yet. Tap the bookmark on a post to save it." />
            </View>
          }
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          renderItem={({ item }) => (
            <PostCard post={item} isVisible={visibleId === item.id} />
          )}
        />
      ) : (
        <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: 32 }}>
          <Pressable
            onPress={() => setNewOpen(true)}
            style={[styles.newCollection, { borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel="Create a collection">
            <Ionicons name="add" size={22} color={theme.text} />
            <Text style={[styles.newCollectionText, { color: theme.text }]}>New collection</Text>
          </Pressable>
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
      <Sheet visible={menuPost !== null} onClose={() => setMenuPost(null)} title="Saved post">
        <ListRow
          title="Unsave"
          icon="bookmark-outline"
          onPress={() => {
            if (menuPost) toggleSaved(menuPost);
            setMenuPost(null);
            show('Removed from saved');
          }}
        />
        <ListRow
          title="Add to collection"
          icon="albums-outline"
          onPress={() => {
            if (menuPost) {
              const target = myCollections[0];
              if (target) {
                addToCollection(target.id, menuPost);
                show(`Saved to ${target.name}`);
              } else {
                setNewOpen(true);
              }
            }
            setMenuPost(null);
          }}
        />
        <ListRow
          title="Share"
          icon="paper-plane-outline"
          onPress={() => {
            const id = menuPost;
            setMenuPost(null);
            if (id) go(`/post/${id}/share`);
          }}
        />
      </Sheet>

      <Sheet visible={newOpen} onClose={() => setNewOpen(false)} title="New collection">
        <TextInput
          value={newName}
          onChangeText={setNewName}
          placeholder="Collection name"
          placeholderTextColor={theme.textMuted}
          style={[styles.newInput, { color: theme.text, borderColor: theme.border }]}
          accessibilityLabel="Collection name"
        />
        <Pressable
          onPress={() => {
            if (!newName.trim()) return;
            const cover = savedPosts[0]?.image;
            const coverUri = typeof cover === 'string' ? cover : typeof cover === 'object' && cover && 'uri' in cover ? cover.uri : '';
            createCollection(newName, coverUri, []);
            setNewName('');
            setNewOpen(false);
            show('Collection created');
          }}
          style={styles.newSave}
          accessibilityRole="button">
          <Text style={styles.newSaveText}>Create</Text>
        </Pressable>
      </Sheet>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', paddingTop: 12 },
  tabLabel: { fontSize: 13, fontWeight: '700' },
  underline: { height: 2, width: '100%', marginTop: 10 },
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
  newCollection: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, minHeight: 50, marginBottom: 12 },
  newCollectionText: { fontSize: 14, fontWeight: '700' },
  newInput: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15 },
  newSave: { minHeight: 46, borderRadius: 10, backgroundColor: '#0095F6', alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  newSaveText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  collectionName: { fontSize: 15, fontWeight: '700' },
  collectionCount: { fontSize: 12, marginTop: 2 },
});
