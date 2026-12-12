/**
 * Archive — /profile/:username/archive
 *
 * Deep link: esogram://profile/alex_travels/archive
 *
 * Posts Archive: tap a tile for Restore / Delete / View.
 * Stories Archive: tap opens the highlight viewer.
 */
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { ApiError, deletePost } from '@/lib/api';
import type { ArchivePost } from '@/lib/profileData';
import { toImageSource } from '@/lib/feed';
import { Empty, Notice, ScreenHeader, Sheet, useNotice } from '@/components/profile/ui';
import { restorePostEverywhere } from '@/lib/postRemoval';
import { go } from '@/utils/navigation';

type TabKey = 'posts' | 'stories';

export default function ArchiveScreen() {
  const { username: raw } = useLocalSearchParams<{ username?: string }>();
  const theme = useTheme();
  const { width, gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const archivePosts = useProfileStore((state) => state.archivePosts);
  const archiveStories = useProfileStore((state) => state.archiveStories);
  const deleteArchivePost = useProfileStore((state) => state.deleteArchivePost);
  const { notice, show } = useNotice();
  const [tab, setTab] = useState<TabKey>('posts');
  const [selected, setSelected] = useState<ArchivePost | null>(null);

  const username = typeof raw === 'string' && raw ? raw : me;
  const isMe = username === me;
  const myPosts = useMemo(
    () => archivePosts.filter((post) => post.username === username),
    [archivePosts, username]
  );
  const myStories = useMemo(
    () => archiveStories.filter((story) => story.username === username),
    [archiveStories, username]
  );
  const tile = Math.floor((width - 2) / 3);

  const restore = (post: ArchivePost) => {
    // Restore also clears the "keep out of the feed" mark that archiving set.
    restorePostEverywhere(post.id);
    setSelected(null);
    show('Post restored to profile');
  };

  const remove = (post: ArchivePost) => {
    Alert.alert(
      'Delete post?',
      'The photo or video is removed from storage too, so the space comes back. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            // The Worker deletes the row and its R2 file. The device copy goes
            // only after that succeeds, so the two never disagree.
            try {
              await deletePost(post.id);
            } catch (error) {
              // A post that exists only on this device still goes.
              if (!(error instanceof ApiError && error.status === 404)) {
                show('Could not delete. Check your connection and try again.');
                return;
              }
            }
            deleteArchivePost(post.id);
            setSelected(null);
            show('Post deleted from your profile and from storage');
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title="Archive" subtitle={`@${username}`} />

      <Pressable
        onPress={() => go(`/profile/${username}/archive/stories`)}
        style={[styles.storyArchive, { borderColor: theme.border }]}
        accessibilityRole="button"
        accessibilityLabel="Open the 24 hour story archive"
      >
        <Text style={[styles.storyArchiveText, { color: theme.text }]}>Story archive (24 hours)</Text>
        <Text style={[styles.storyArchiveLink, { color: theme.textMuted }]}>Open</Text>
      </Pressable>

      <View style={[styles.tabs, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => setTab('posts')} style={styles.tab} accessibilityRole="tab">
          <Text style={[styles.tabLabel, { color: tab === 'posts' ? theme.text : theme.textMuted }]}>Posts Archive</Text>
          <View style={[styles.underline, { backgroundColor: tab === 'posts' ? theme.text : 'transparent' }]} />
        </Pressable>
        <Pressable onPress={() => setTab('stories')} style={styles.tab} accessibilityRole="tab">
          <Text style={[styles.tabLabel, { color: tab === 'stories' ? theme.text : theme.textMuted }]}>Stories Archive</Text>
          <View style={[styles.underline, { backgroundColor: tab === 'stories' ? theme.text : 'transparent' }]} />
        </Pressable>
      </View>

      {!isMe ? (
        <Empty text="The archive is private to this account." />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
          {tab === 'posts' ? (
            myPosts.length === 0 ? (
              <Empty text="No archived posts." />
            ) : (
              <View style={styles.grid}>
                {myPosts.map((post) => (
                  <Pressable
                    key={post.id}
                    onPress={() => setSelected(post)}
                    style={{ width: tile, height: tile, padding: 1 }}
                    accessibilityRole="button"
                    accessibilityLabel="Archived post options">
                    <Image source={toImageSource(post.image)} style={styles.tile} />
                  </Pressable>
                ))}
              </View>
            )
          ) : myStories.length === 0 ? (
            <Empty text="No archived stories." />
          ) : (
            <View style={styles.grid}>
              {myStories.map((story) => (
                <Pressable
                  key={story.id}
                  onPress={() => go(`/profile/${username}/highlight/archive`)}
                  style={{ width: tile, height: tile, padding: 1 }}
                  accessibilityRole="button"
                  accessibilityLabel="Open archived story">
                  <Image source={toImageSource(story.image)} style={styles.tile} />
                </Pressable>
              ))}
            </View>
          )}
        </ScrollView>
      )}

      <Sheet visible={selected !== null} onClose={() => setSelected(null)} title="Archived post">
        <Pressable
          onPress={() => selected && restore(selected)}
          style={[styles.sheetRow, { borderBottomColor: theme.border }]}
          accessibilityRole="button">
          <Text style={[styles.sheetRowText, { color: theme.text }]}>Restore</Text>
        </Pressable>
        <Pressable
          onPress={() => selected && remove(selected)}
          style={[styles.sheetRow, { borderBottomColor: theme.border }]}
          accessibilityRole="button">
          <Text style={[styles.sheetRowText, { color: theme.danger }]}>Delete</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            if (!selected) return;
            // View: restore, then open the post so the detail screen has a row.
            restorePostEverywhere(selected.id);
            const id = selected.id;
            setSelected(null);
            go(`/post/${id}`);
          }}
          style={[styles.sheetRow, { borderBottomColor: theme.border }]}
          accessibilityRole="button">
          <Text style={[styles.sheetRowText, { color: theme.text }]}>View</Text>
        </Pressable>
      </Sheet>

      <Notice message={notice} />
      <Text style={[styles.hint, { color: theme.textMuted, paddingHorizontal: gutter }]}>
        Only you can see your archive.
      </Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  storyArchive: {
    marginHorizontal: 16,
    marginTop: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  storyArchiveText: { fontSize: 14, fontWeight: '600' },
  storyArchiveLink: { fontSize: 12, fontWeight: '600' },
  screen: { flex: 1 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', paddingTop: 12 },
  tabLabel: { fontSize: 13, fontWeight: '700' },
  underline: { height: 2, width: '100%', marginTop: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { width: '100%', height: '100%', backgroundColor: '#EFEFEF' },
  sheetRow: { minHeight: 52, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  sheetRowText: { fontSize: 15, fontWeight: '600' },
  hint: { fontSize: 11, textAlign: 'center', paddingBottom: 12 },
});
