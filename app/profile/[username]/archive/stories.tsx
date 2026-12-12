/**
 * Story archive — /profile/:username/archive/stories
 * (esogram://profile/alex_travels/archive/stories).
 *
 * Settings → Save to archive puts every published story here. A tile opens the
 * viewer at that story; the viewer's Delete removes it from the archive too.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { FlatList, ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { STORY } from '@/lib/storyTheme';
import { storyTimeAgo } from '@/lib/storyData';
import { useProfileStore } from '@/store/profileStore';
import { StoryThumbnail } from '@/components/story/StoryMedia';
import { fetchStoryArchive } from '@/lib/highlightApi';
import { useHighlightData } from '@/hooks/useHighlightData';
import { storyFromRow } from '@/store/storyStore';
import { go, goBack } from '@/utils/navigation';

export default function StoryArchiveScreen() {
  const { username: raw } = useLocalSearchParams<{ username?: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const me = useProfileStore((state) => state.me);
  const username = typeof raw === 'string' && raw ? raw : me;
  const isMine = username === me;

  const load = useCallback(() => fetchStoryArchive(), []);
  const { data, loading, error, reload } = useHighlightData(isMine && me ? 'story-archive' : null, load);
  const stories = useMemo(() => data?.map(storyFromRow) ?? [], [data]);

  const tile = (width - 4) / 3;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => goBack(`/profile/${username}/archive`)} hitSlop={10} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={STORY.text} />
        </Pressable>
        <Text style={styles.title}>Story archive</Text>
        <Pressable onPress={() => go('/story/settings')} hitSlop={10} accessibilityLabel="Story settings">
          <Ionicons name="settings-outline" size={21} color={STORY.text} />
        </Pressable>
      </View>

      {loading ? <ActivityIndicator color={STORY.text} /> : error ? (
        <Pressable onPress={reload} style={styles.primary}><Text style={styles.primaryText}>Retry loading archive</Text></Pressable>
      ) : <FlatList
        data={stories}
        keyExtractor={(item) => item.id}
        numColumns={3}
        columnWrapperStyle={styles.row}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={
          stories.length ? (
            <Text style={styles.count}>{stories.length} archived stories</Text>
          ) : null
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="albums-outline" size={44} color={STORY.muted} />
            <Text style={styles.emptyTitle}>No archived stories</Text>
            <Text style={styles.emptyText}>
              {isMine
                ? 'After 24 hours, stories saved with Save to archive appear here.'
                : 'Only the owner can see this archive.'}
            </Text>
            {isMine ? (
              <Pressable onPress={() => go('/story/settings')} style={styles.primary}>
                <Text style={styles.primaryText}>Open story settings</Text>
              </Pressable>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => go(`/profile/${username}/highlight/archive?storyId=${encodeURIComponent(item.id)}`)}
            style={[styles.tile, { width: tile, height: tile * 1.6 }]}
            accessibilityRole="button"
            accessibilityLabel={`Open archived story from ${storyTimeAgo(item.createdAt)} ago`}
          >
            {item.kind === 'text' ? (
              <View style={[styles.textTile, { backgroundColor: item.background ?? '#1D3B53' }]}>
                <Text style={styles.textTileText} numberOfLines={4}>
                  {item.text}
                </Text>
              </View>
            ) : (
              <StoryThumbnail uri={item.image} style={styles.image} />
            )}
            <View style={styles.badge}>
              <Ionicons
                name={item.kind === 'video' ? 'videocam' : item.kind === 'boomerang' ? 'repeat' : 'image'}
                size={11}
                color="#FFFFFF"
              />
              <Text style={styles.badgeText}>{storyTimeAgo(item.createdAt)}</Text>
            </View>
          </Pressable>
        )}
      />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: STORY.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: { color: STORY.text, fontSize: 17, fontWeight: '700' },
  count: { color: STORY.muted, fontSize: 12, paddingHorizontal: 16, paddingVertical: 8 },
  row: { gap: 2, paddingHorizontal: 2, marginBottom: 2 },
  tile: { overflow: 'hidden', backgroundColor: '#1C1C1E' },
  image: { width: '100%', height: '100%' },
  textTile: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 10 },
  textTileText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  badge: {
    position: 'absolute',
    left: 5,
    bottom: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  badgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '600' },
  empty: { alignItems: 'center', paddingTop: 80, paddingHorizontal: 26, gap: 8 },
  emptyTitle: { color: STORY.text, fontSize: 18, fontWeight: '700' },
  emptyText: { color: STORY.muted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  primary: {
    marginTop: 8,
    backgroundColor: STORY.blue,
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
