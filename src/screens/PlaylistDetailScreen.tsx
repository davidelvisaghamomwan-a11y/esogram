import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { FeedPost } from '@/lib/feed';
import { fetchPlaylist, removePlaylistItem, type Playlist } from '@/lib/playlistsApi';
import { useTheme } from '@/lib/theme';

export function PlaylistDetailScreen() {
  const { playlistId } = useLocalSearchParams<{ playlistId: string }>();
  const id = Array.isArray(playlistId) ? playlistId[0] : playlistId;
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [items, setItems] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    setError('');
    try {
      const detail = await fetchPlaylist(id);
      setPlaylist(detail.playlist);
      setItems(detail.items);
    } catch {
      setError('This playlist could not load.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const removeItem = (postId: string) => {
    if (!id) return;
    Alert.alert('Remove from playlist?', 'The post stays on the profile and in the feed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void removePlaylistItem(id, postId)
            .then(() => {
              setItems((current) => current.filter((item) => item.id !== postId));
              setPlaylist((current) => (current ? { ...current, item_count: Math.max(0, current.item_count - 1) } : current));
            })
            .catch(() => Alert.alert('Could not remove the post', 'Try again.'));
        },
      },
    ]);
  };

  const openItem = (item: FeedPost) => {
    const isVideo = item.media.some((media) => media.type === 'video');
    router.push((isVideo ? `/reel/${encodeURIComponent(item.id)}` : `/post/${encodeURIComponent(item.id)}`) as never);
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          style={styles.icon}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/playlists' as never))}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
            {playlist?.name ?? 'Playlist'}
          </Text>
          {playlist ? (
            <Text style={[styles.subtitle, { color: theme.textMuted }]} numberOfLines={1}>
              {playlist.item_count} {playlist.item_count === 1 ? 'video' : 'videos'} · {playlist.is_private ? 'Only you' : 'Public'}
            </Text>
          ) : null}
        </View>
        <View style={styles.icon} />
      </View>

      {loading ? <ActivityIndicator color={theme.accent} style={styles.loader} /> : null}
      {error ? (
        <View style={styles.emptyWrap}>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>{error}</Text>
          <Pressable onPress={() => void load()} style={[styles.retry, { backgroundColor: theme.accent }]} accessibilityRole="button">
            <Text style={[styles.retryText, { color: theme.onAccent }]}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {!loading && !error ? (
        <ScrollView
          contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 28 }]}
          refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}
          showsVerticalScrollIndicator={false}>
          {playlist?.description ? (
            <Text style={[styles.description, { color: theme.textMuted }]}>{playlist.description}</Text>
          ) : null}
          {items.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Ionicons name="bookmark-outline" size={44} color={theme.textMuted} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>This playlist is empty</Text>
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                Open a video, tap Share, then choose Save to playlist.
              </Text>
            </View>
          ) : null}
          {items.map((item, index) => {
            const isVideo = item.media.some((media) => media.type === 'video');
            const thumbMedia = item.image ?? item.media[0]?.thumbnail ?? item.media[0]?.url;
            const thumb = typeof thumbMedia === 'string'
              ? thumbMedia
              : thumbMedia && typeof thumbMedia === 'object' && 'uri' in thumbMedia
                ? thumbMedia.uri
                : '';
            return (
              <View key={item.id} style={[styles.row, { borderColor: theme.border }]}>
                <Pressable
                  onPress={() => openItem(item)}
                  style={styles.rowMain}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${isVideo ? 'reel' : 'post'} by ${item.author.username}`}>
                  <View style={[styles.thumb, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                    {thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                    {isVideo ? (
                      <View style={styles.playBadge}>
                        <Ionicons name="play" size={14} color="#fff" />
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={1}>
                      @{item.author.username}
                    </Text>
                    <Text style={[styles.rowCaption, { color: theme.textMuted }]} numberOfLines={2}>
                      {item.caption || `${isVideo ? 'Reel' : 'Post'} ${index + 1}`}
                    </Text>
                  </View>
                </Pressable>
                <Pressable
                  onPress={() => removeItem(item.id)}
                  hitSlop={8}
                  style={styles.removeButton}
                  accessibilityRole="button"
                  accessibilityLabel="Remove from playlist">
                  <Ionicons name="close-circle-outline" size={24} color={theme.textMuted} />
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 8 },
  icon: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1, alignItems: 'center' },
  title: { fontSize: 17, fontWeight: '800', maxWidth: '100%' },
  subtitle: { fontSize: 12, marginTop: 1 },
  loader: { paddingVertical: 48 },
  body: { paddingHorizontal: 16, paddingTop: 8, gap: 8 },
  description: { fontSize: 13, lineHeight: 19, paddingBottom: 4 },
  emptyWrap: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24, gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  retry: { marginTop: 8, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10 },
  retryText: { fontSize: 14, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 },
  thumb: { width: 64, height: 84, borderRadius: 9, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  playBadge: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, minWidth: 0, gap: 4 },
  rowTitle: { fontSize: 14, fontWeight: '800' },
  rowCaption: { fontSize: 13, lineHeight: 18 },
  removeButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
});
