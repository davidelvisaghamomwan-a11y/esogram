/**
 * One collection — /profile/:username/saved/collection/:collectionId
 *
 * Deep link: instaclone://profile/alex_travels/saved/collection/travel-spots
 *
 * Post tap opens the post detail.
 */
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { Empty, ListRow, Notice, ScreenHeader, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';
import { generateCollectionLink } from '@/utils/deepLink';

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
  const removeFromCollection = useProfileStore((state) => state.removeFromCollection);
  const renameCollection = useProfileStore((state) => state.renameCollection);
  const deleteCollection = useProfileStore((state) => state.deleteCollection);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState('');
  const { notice, show } = useNotice();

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
      <ScreenHeader
        title={collection.name}
        subtitle={`${items.length} posts`}
        right={
          <Pressable
            onPress={() => setMenuOpen(true)}
            style={{ width: 48, height: 44, alignItems: 'center', justifyContent: 'center' }}
            accessibilityRole="button"
            accessibilityLabel="Collection options">
            <Ionicons name="ellipsis-horizontal" size={21} color={theme.text} />
          </Pressable>
        }
      />
      {items.length === 0 ? (
        <Empty text="This collection is empty." />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
          <View style={styles.grid}>
            {items.map((post) => (
              <Pressable
                key={post.id}
                onPress={() => go(`/post/${post.id}`)}
                onLongPress={() => removeFromCollection(collection.id, post.id)}
                style={{ width: tile, height: tile, padding: 1 }}
                accessibilityRole="button"
                accessibilityLabel="Open post">
                <Image source={{ uri: post.image }} style={styles.tile} />
              </Pressable>
            ))}
          </View>
        </ScrollView>
      )}

      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title={collection.name}>
        <ListRow
          title="Edit name"
          icon="create-outline"
          onPress={() => {
            setName(collection.name);
            setMenuOpen(false);
            setEditOpen(true);
          }}
        />
        <ListRow
          title="Share collection"
          icon="paper-plane-outline"
          onPress={async () => {
            await Clipboard.setStringAsync(generateCollectionLink(username, collection.id));
            setMenuOpen(false);
            show('Collection link copied');
          }}
        />
        <ListRow
          title="Delete collection"
          icon="trash-outline"
          destructive
          onPress={() => {
            setMenuOpen(false);
            Alert.alert('Delete collection?', 'The posts stay saved; only this collection is removed.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => {
                  deleteCollection(collection.id);
                  goBack(`/profile/${username}/saved`);
                },
              },
            ]);
          }}
        />
      </Sheet>

      <Sheet visible={editOpen} onClose={() => setEditOpen(false)} title="Edit collection">
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Collection name"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          accessibilityLabel="Collection name"
        />
        <Pressable
          onPress={() => {
            if (!name.trim()) return;
            renameCollection(collection.id, name);
            setEditOpen(false);
            show('Collection renamed');
          }}
          style={styles.save}
          accessibilityRole="button">
          <Text style={styles.saveText}>Save</Text>
        </Pressable>
      </Sheet>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15 },
  save: { minHeight: 46, borderRadius: 10, backgroundColor: '#0095F6', alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  saveText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  tile: { width: '100%', height: '100%', backgroundColor: '#EFEFEF' },
});
